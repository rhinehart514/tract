// The one error the domain throws. `status` maps to HTTP; `code` lets agents
// branch on the reason without parsing text.
export class GtmError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "invalid") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class TruthError extends GtmError {
  constructor(message: string, code = "truth_invalid") {
    super(message, 422, code);
  }
}
