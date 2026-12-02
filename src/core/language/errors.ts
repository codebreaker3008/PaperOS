export class ExprError extends Error {
  constructor(
    message: string,
    public pos: number,
    public code = 'EXPR_SYNTAX',
  ) {
    super(message);
    this.name = 'ExprError';
  }
}

/** Raised during evaluation; the runtime attaches instruction context. */
export class EvalError extends Error {
  constructor(
    message: string,
    public code: string,
    public hint?: string,
  ) {
    super(message);
    this.name = 'EvalError';
  }
}
