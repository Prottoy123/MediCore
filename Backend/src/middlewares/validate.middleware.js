const REQUEST_TARGETS = ["body", "query", "params"];

/**
 * Validates incoming request data (body, query, params) against a Zod schema.
 * Supports either an envelope schema ({ body, query, params }) or a direct body schema.
 *
 * @param {import("zod").ZodType} schema - Zod schema to validate against.
 * @returns {Function} Express middleware function.
 */
const validate = (schema) => {
  return async (req, _res, next) => {
    try {
      const shapeKeys =
        schema && typeof schema.shape === "object" && schema.shape !== null
          ? Object.keys(schema.shape)
          : [];

      const isEnvelopeSchema =
        shapeKeys.length > 0 &&
        shapeKeys.every((key) => REQUEST_TARGETS.includes(key));

      if (isEnvelopeSchema) {
        const parsed = await schema.parseAsync({
          body: req.body,
          query: req.query,
          params: req.params,
        });

        // Express 5 defines req.query as a read-only getter, so store parsed values on req.validated
        req.validated = parsed;
        if (parsed.body !== undefined) {
          req.body = parsed.body;
        }
        return next();
      }

      const parsedBody = await schema.parseAsync(req.body);
      req.validated = {
        ...(req.validated || {}),
        body: parsedBody,
      };
      req.body = parsedBody;

      return next();
    } catch (error) {
      return next(error);
    }
  };
};

export { validate };
export default validate;
