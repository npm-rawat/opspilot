import { HttpException, type HttpStatus } from '@nestjs/common';

/** An error with a stable `code` that clients can switch on. */
export class ApiException extends HttpException {
    constructor(status: HttpStatus, code: string, message: string, details?: unknown) {
        super({ code, message, details }, status);
    }
}
