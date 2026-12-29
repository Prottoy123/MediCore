import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.config.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  generateTokens,
  hashToken,
  verifyTokenHash,
  getCookieOptions,
} from "../utils/token.js";
import { createAuditLog, getClientIp } from "../service/audit.service.js";
import { getTodayUtc } from "../service/appointment.service.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_GENDERS = ["MALE", "FEMALE", "OTHER"];
const ACCESS_COOKIE_MAX_AGE = 15 * 60 * 1000; // 15 minutes
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days

// Remove sensitive fields before sending user data to frontend
const sanitizeUser = (user) => {
  if (!user) return null;
  const { passwordHash, refreshTokenHash, ...safeUser } = user;
  return safeUser;
};

// Generate collision-safe unified patient code (e.g., MC-PT-482910A3)
const generatePatientCode = () => {
  const timePart = Date.now().toString().slice(-6);
  const randomPart = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `MC-PT-${timePart}${randomPart}`;
};

// Common user include shape for login / profile hydration
const USER_PROFILE_INCLUDE = {
  branch: {
    select: { id: true, code: true, name: true, city: true },
  },
  patientProfile: {
    select: {
      id: true,
      patientCode: true,
      dateOfBirth: true,
      gender: true,
      bloodGroup: true,
      allergies: true,
      chronicConditions: true,
      emergencyContact: true,
      address: true,
    },
  },
  doctorProfile: {
    select: {
      id: true,
      bmdcRegistration: true,
      specialization: true,
      qualifications: true,
      consultationFee: true,
      slotDurationMin: true,
      canApproveReports: true,
      isVerified: true,
    },
  },
};

export const registerPatient = asyncHandler(async (req, res) => {
  const {
    fullName,
    email,
    phone,
    password,
    role,
    dateOfBirth,
    gender,
    bloodGroup,
    emergencyContact,
    address,
  } = req.body;

  // Zero-Trust Gate: block any attempt to self-register as ADMIN, DOCTOR, or STAFF
  if (role && String(role).toUpperCase() !== "PATIENT") {
    throw new ApiError(
      403,
      "Public registration is restricted to patients only."
    );
  }

  // Validate required inputs
  if (!fullName || !email || !phone || !password) {
    throw new ApiError(
      400,
      "Full name, email, phone, and password are required."
    );
  }

  const normalizedName = String(fullName).trim();
  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedPhone = String(phone).trim();

  if (normalizedName.length < 2) {
    throw new ApiError(400, "Full name must be at least 2 characters.");
  }

  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw new ApiError(400, "Please provide a valid email address.");
  }

  if (normalizedPhone.length < 10) {
    throw new ApiError(400, "Please provide a valid phone number.");
  }

  if (String(password).length < 8) {
    throw new ApiError(400, "Password must be at least 8 characters long.");
  }

  // Validate optional dateOfBirth
  let parsedDob = null;
  if (dateOfBirth) {
    parsedDob = new Date(dateOfBirth);
    if (Number.isNaN(parsedDob.getTime())) {
      throw new ApiError(400, "Invalid dateOfBirth format.");
    }
    if (parsedDob > new Date()) {
      throw new ApiError(400, "Date of birth cannot be in the future.");
    }
  }

  // Validate optional gender
  let normalizedGender = null;
  if (gender) {
    normalizedGender = String(gender).toUpperCase();
    if (!VALID_GENDERS.includes(normalizedGender)) {
      throw new ApiError(400, "Gender must be MALE, FEMALE, or OTHER.");
    }
  }

  // Check duplicate email or phone
  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [{ email: normalizedEmail }, { phone: normalizedPhone }],
    },
    select: { id: true, email: true, phone: true },
  });

  if (existingUser) {
    const field =
      existingUser.email === normalizedEmail ? "email" : "phone number";
    throw new ApiError(409, `An account with this ${field} already exists.`);
  }

  const passwordHash = await bcrypt.hash(String(password), 10);
  const patientCode = generatePatientCode();

  // Atomic transaction: User + Unified PatientProfile + Token + AuditLog
  const { createdUser, accessToken, refreshToken } = await prisma.$transaction(
    async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: normalizedName,
          email: normalizedEmail,
          phone: normalizedPhone,
          passwordHash,
          role: "PATIENT",
          status: "ACTIVE",
          patientProfile: {
            create: {
              patientCode,
              dateOfBirth: parsedDob,
              gender: normalizedGender,
              bloodGroup: bloodGroup ? String(bloodGroup).trim() : null,
              emergencyContact: emergencyContact
                ? String(emergencyContact).trim()
                : null,
              address: address ? String(address).trim() : null,
            },
          },
        },
        include: USER_PROFILE_INCLUDE,
      });

      const tokens = generateTokens(user);

      await tx.user.update({
        where: { id: user.id },
        data: { refreshTokenHash: hashToken(tokens.refreshToken) },
      });

      await createAuditLog(tx, {
        actorId: user.id,
        actorRole: "PATIENT",
        action: "PATIENT_REGISTERED",
        entityType: "User",
        entityId: user.id,
        afterData: {
          email: user.email,
          patientCode,
        },
        ipAddress: getClientIp(req),
      });

      return {
        createdUser: user,
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      };
    }
  );

  return res
    .status(201)
    .cookie("accessToken", accessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE))
    .cookie(
      "refreshToken",
      refreshToken,
      getCookieOptions(REFRESH_COOKIE_MAX_AGE)
    )
    .json(
      new ApiResponse(
        201,
        {
          user: sanitizeUser(createdUser),
          accessToken,
          refreshToken,
        },
        "Patient registered successfully."
      )
    );
});

export const loginUser = asyncHandler(async (req, res) => {
  const { email, phone, identifier, password } = req.body;

  // Allow login via email, phone, or generic identifier field
  const rawLoginId = identifier || email || phone;

  if (!rawLoginId || !password) {
    throw new ApiError(400, "Email/phone and password are required.");
  }

  const cleanId = String(rawLoginId).trim();
  const isEmailLogin = cleanId.includes("@");

  const user = await prisma.user.findUnique({
    where: isEmailLogin
      ? { email: cleanId.toLowerCase() }
      : { phone: cleanId },
    include: USER_PROFILE_INCLUDE,
  });

  // Generic error message prevents attackers from checking which emails exist
  if (!user) {
    throw new ApiError(401, "Invalid credentials.");
  }

  const isPasswordValid = await bcrypt.compare(
    String(password),
    user.passwordHash
  );

  if (!isPasswordValid) {
    throw new ApiError(401, "Invalid credentials.");
  }

  // Account status enforcement
  if (user.status === "SUSPENDED") {
    throw new ApiError(
      403,
      "Your account has been suspended. Please contact administration."
    );
  }

  if (user.status === "PENDING") {
    throw new ApiError(
      403,
      "Your account is pending approval. Please wait for verification."
    );
  }

  const { accessToken, refreshToken } = generateTokens(user);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: hashToken(refreshToken) },
    });

    await createAuditLog(tx, {
      actorId: user.id,
      actorRole: user.role,
      branchId: user.branchId,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: user.id,
      ipAddress: getClientIp(req),
    });
  });

  return res
    .status(200)
    .cookie("accessToken", accessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE))
    .cookie(
      "refreshToken",
      refreshToken,
      getCookieOptions(REFRESH_COOKIE_MAX_AGE)
    )
    .json(
      new ApiResponse(
        200,
        {
          user: sanitizeUser(user),
          accessToken,
          refreshToken,
        },
        "Login successful."
      )
    );
});

export const refreshAccessToken = asyncHandler(async (req, res) => {
  const incomingToken = req.cookies?.refreshToken || req.body?.refreshToken;

  if (!incomingToken) {
    throw new ApiError(401, "Refresh token is required.");
  }

  let decoded;
  try {
    decoded = jwt.verify(incomingToken, process.env.REFRESH_TOKEN_SECRET);
  } catch (error) {
    throw new ApiError(401, "Invalid or expired refresh token.");
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    select: {
      id: true,
      role: true,
      staffDepartment: true,
      branchId: true,
      status: true,
      refreshTokenHash: true,
    },
  });

  if (!user) {
    throw new ApiError(401, "User session is no longer valid.");
  }

  if (user.status !== "ACTIVE") {
    throw new ApiError(403, "Account is not active.");
  }

  // Reuse Detection: if token hash mismatches, invalidate stored session immediately
  const isTokenMatch = verifyTokenHash(incomingToken, user.refreshTokenHash);

  if (!isTokenMatch) {
    await prisma.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: null },
    });

    res.clearCookie("accessToken", getCookieOptions());
    res.clearCookie("refreshToken", getCookieOptions());

    throw new ApiError(
      401,
      "Refresh token was already used or revoked. Please login again."
    );
  }

  // Issue fresh token pair (Rotation)
  const { accessToken, refreshToken } = generateTokens(user);

  await prisma.user.update({
    where: { id: user.id },
    data: { refreshTokenHash: hashToken(refreshToken) },
  });

  return res
    .status(200)
    .cookie("accessToken", accessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE))
    .cookie(
      "refreshToken",
      refreshToken,
      getCookieOptions(REFRESH_COOKIE_MAX_AGE)
    )
    .json(
      new ApiResponse(
        200,
        { accessToken, refreshToken },
        "Access token refreshed successfully."
      )
    );
});

export const logoutUser = asyncHandler(async (req, res) => {
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: req.user.id },
      data: { refreshTokenHash: null },
    });

    await createAuditLog(tx, {
      actorId: req.user.id,
      actorRole: req.user.role,
      branchId: req.user.branchId,
      action: "USER_LOGOUT",
      entityType: "User",
      entityId: req.user.id,
      ipAddress: getClientIp(req),
    });
  });

  return res
    .status(200)
    .clearCookie("accessToken", getCookieOptions())
    .clearCookie("refreshToken", getCookieOptions())
    .json(new ApiResponse(200, {}, "Logged out successfully."));
});

export const changePassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body;

  if (!oldPassword || !newPassword) {
    throw new ApiError(400, "Old password and new password are required.");
  }

  if (String(newPassword).length < 8) {
    throw new ApiError(400, "New password must be at least 8 characters long.");
  }

  if (String(oldPassword) === String(newPassword)) {
    throw new ApiError(
      400,
      "New password must be different from your current password."
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      role: true,
      staffDepartment: true,
      branchId: true,
      passwordHash: true,
      mustChangePassword: true,
    },
  });

  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  const isOldPasswordCorrect = await bcrypt.compare(
    String(oldPassword),
    user.passwordHash
  );

  if (!isOldPasswordCorrect) {
    throw new ApiError(401, "Current password is incorrect.");
  }

  const newPasswordHash = await bcrypt.hash(String(newPassword), 10);

  // Rotate tokens so any old session is invalidated while keeping current user logged in
  const { accessToken, refreshToken } = generateTokens(user);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newPasswordHash,
        mustChangePassword: false, // Unlocks ForceChangeGuard for new staff/doctors
        refreshTokenHash: hashToken(refreshToken),
      },
    });

    await createAuditLog(tx, {
      actorId: user.id,
      actorRole: user.role,
      branchId: user.branchId,
      action: "PASSWORD_CHANGED",
      entityType: "User",
      entityId: user.id,
      beforeData: { mustChangePassword: user.mustChangePassword },
      afterData: { mustChangePassword: false },
      ipAddress: getClientIp(req),
    });
  });

  return res
    .status(200)
    .cookie("accessToken", accessToken, getCookieOptions(ACCESS_COOKIE_MAX_AGE))
    .cookie(
      "refreshToken",
      refreshToken,
      getCookieOptions(REFRESH_COOKIE_MAX_AGE)
    )
    .json(
      new ApiResponse(
        200,
        {
          mustChangePassword: false,
          accessToken,
          refreshToken,
        },
        "Password updated successfully."
      )
    );
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: USER_PROFILE_INCLUDE,
  });

  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        sanitizeUser(user),
        "Current user profile fetched successfully."
      )
    );
});

export const updateMyProfile = asyncHandler(async (req, res) => {
  const {
    // Common identity fields (All roles: ADMIN, DOCTOR, STAFF, PATIENT)
    fullName,
    phone,
    // Patient-only fields
    dateOfBirth,
    gender,
    bloodGroup,
    allergies,
    chronicConditions,
    emergencyContact,
    address,
    // Doctor-only fields (bmdcRegistration, isVerified, canApproveReports are Admin-only)
    specialization,
    qualifications,
    consultationFee,
    slotDurationMin,
  } = req.body;

  const existingUser = await prisma.user.findUnique({
    where: { id: req.user.id },
    include: {
      patientProfile: true,
      doctorProfile: true,
    },
  });

  if (!existingUser) {
    throw new ApiError(404, "User not found.");
  }

  // 1. Base identity updates (strictly allowlisted for all roles)
  const userUpdateData = {};

  if (fullName !== undefined) {
    const cleanName = String(fullName).trim();
    if (cleanName.length < 2) {
      throw new ApiError(400, "Full name must be at least 2 characters.");
    }
    userUpdateData.fullName = cleanName;
  }

  if (phone !== undefined) {
    const cleanPhone = String(phone).trim();
    if (cleanPhone.length < 10) {
      throw new ApiError(400, "Please provide a valid phone number.");
    }
    if (cleanPhone !== existingUser.phone) {
      const phoneTaken = await prisma.user.findUnique({
        where: { phone: cleanPhone },
        select: { id: true },
      });
      if (phoneTaken) {
        throw new ApiError(409, "This phone number is already in use.");
      }
      userUpdateData.phone = cleanPhone;
    }
  }

  // 2. Patient medical metadata updates (PATIENT only)
  const patientUpdateData = {};

  if (existingUser.role === "PATIENT" && existingUser.patientProfile) {
    if (dateOfBirth !== undefined) {
      if (dateOfBirth === null || dateOfBirth === "") {
        patientUpdateData.dateOfBirth = null;
      } else {
        const parsedDob = new Date(dateOfBirth);
        if (Number.isNaN(parsedDob.getTime()) || parsedDob > new Date()) {
          throw new ApiError(400, "Please provide a valid past dateOfBirth.");
        }
        patientUpdateData.dateOfBirth = parsedDob;
      }
    }

    if (gender !== undefined) {
      if (gender === null || gender === "") {
        patientUpdateData.gender = null;
      } else {
        const normalizedGender = String(gender).toUpperCase();
        if (!VALID_GENDERS.includes(normalizedGender)) {
          throw new ApiError(400, "Gender must be MALE, FEMALE, or OTHER.");
        }
        patientUpdateData.gender = normalizedGender;
      }
    }

    if (bloodGroup !== undefined) {
      patientUpdateData.bloodGroup = bloodGroup
        ? String(bloodGroup).trim()
        : null;
    }

    if (emergencyContact !== undefined) {
      patientUpdateData.emergencyContact = emergencyContact
        ? String(emergencyContact).trim()
        : null;
    }

    if (address !== undefined) {
      patientUpdateData.address = address ? String(address).trim() : null;
    }

    if (allergies !== undefined) {
      if (!Array.isArray(allergies)) {
        throw new ApiError(400, "Allergies must be an array of strings.");
      }
      patientUpdateData.allergies = allergies
        .map((item) => String(item).trim())
        .filter(Boolean);
    }

    if (chronicConditions !== undefined) {
      if (!Array.isArray(chronicConditions)) {
        throw new ApiError(
          400,
          "Chronic conditions must be an array of strings."
        );
      }
      patientUpdateData.chronicConditions = chronicConditions
        .map((item) => String(item).trim())
        .filter(Boolean);
    }
  }

  // 3. Doctor professional metadata updates (DOCTOR only)
  const doctorUpdateData = {};

  if (existingUser.role === "DOCTOR" && existingUser.doctorProfile) {
    if (specialization !== undefined) {
      const cleanSpec = String(specialization).trim();
      if (cleanSpec.length < 2) {
        throw new ApiError(400, "Specialization must be at least 2 characters.");
      }
      doctorUpdateData.specialization = cleanSpec;
    }

    if (qualifications !== undefined) {
      if (!Array.isArray(qualifications)) {
        throw new ApiError(400, "Qualifications must be an array of strings.");
      }
      doctorUpdateData.qualifications = qualifications
        .map((item) => String(item).trim())
        .filter(Boolean);
    }

    if (consultationFee !== undefined) {
      const parsedFee = Number(consultationFee);
      if (
        consultationFee === null ||
        consultationFee === "" ||
        typeof consultationFee === "boolean" ||
        !Number.isFinite(parsedFee) ||
        parsedFee < 0 ||
        parsedFee > 99999999.99
      ) {
        throw new ApiError(
          400,
          "consultationFee must be a finite number between 0 and 99,999,999.99."
        );
      }
      doctorUpdateData.consultationFee = parsedFee;
    }

    if (slotDurationMin !== undefined) {
      const parsedDuration = parseInt(slotDurationMin, 10);
      if (
        Number.isNaN(parsedDuration) ||
        parsedDuration < 5 ||
        parsedDuration > 120
      ) {
        throw new ApiError(
          400,
          "slotDurationMin must be between 5 and 120 minutes."
        );
      }

      // Only block if slotDurationMin is actually changing while active appointments exist
      if (parsedDuration !== existingUser.doctorProfile.slotDurationMin) {
        const todayUtc = getTodayUtc();

        const activeUpcomingCount = await prisma.appointment.count({
          where: {
            doctorId: existingUser.doctorProfile.id,
            appointmentDate: { gte: todayUtc },
            status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
          },
        });

        if (activeUpcomingCount > 0) {
          throw new ApiError(
            400,
            "Cannot change slot duration while you have active upcoming appointments."
          );
        }

        doctorUpdateData.slotDurationMin = parsedDuration;
      }
    }
  }

  const hasUserUpdates = Object.keys(userUpdateData).length > 0;
  const hasPatientUpdates = Object.keys(patientUpdateData).length > 0;
  const hasDoctorUpdates = Object.keys(doctorUpdateData).length > 0;

  if (!hasUserUpdates && !hasPatientUpdates && !hasDoctorUpdates) {
    throw new ApiError(400, "No valid fields provided to update.");
  }

  const updatedUser = await prisma.$transaction(async (tx) => {
    if (hasUserUpdates) {
      await tx.user.update({
        where: { id: existingUser.id },
        data: userUpdateData,
      });
    }

    if (hasPatientUpdates) {
      await tx.patientProfile.update({
        where: { userId: existingUser.id },
        data: patientUpdateData,
      });
    }

    if (hasDoctorUpdates) {
      await tx.doctorProfile.update({
        where: { userId: existingUser.id },
        data: doctorUpdateData,
      });
    }

    await createAuditLog(tx, {
      actorId: existingUser.id,
      actorRole: existingUser.role,
      branchId: existingUser.branchId,
      action: "PROFILE_UPDATED",
      entityType: "User",
      entityId: existingUser.id,
      afterData: {
        ...userUpdateData,
        ...patientUpdateData,
        ...doctorUpdateData,
      },
      ipAddress: getClientIp(req),
    });

    return tx.user.findUnique({
      where: { id: existingUser.id },
      include: USER_PROFILE_INCLUDE,
    });
  });

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        sanitizeUser(updatedUser),
        "Profile updated successfully."
      )
    );
});
