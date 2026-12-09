import type { IncomingMessage, ServerResponse } from 'node:http';
import {
    ArgumentsHost,
    Catch,
    ExceptionFilter,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { ApiError } from '@opspilot/shared/contracts';
import { requestId } from '../request-id';

const CODES: Partial<Record<number, string>> = {
    400: 'bad_request',
    401: 'unauthorized',
    403: 'forbidden',
    404: 'not_found',
    413: 'payload_too_large',
    429: 'rate_limited',
};

/** The 4xx status of a body-parser error, which is not an `HttpException`. */
function clientStatus(exception: unknown): number | undefined {
    if (!(exception instanceof Error) || !('expose' in exception)) return undefined;
    const status = (exception as Error & { status?: unknown }).status;
    return typeof status === 'number' && status >= 400 && status < 500
        ? status
        : undefined;
}

/** Turns every failure into `{ code, message, requestId, details? }`. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(ApiExceptionFilter.name);

    constructor(private readonly adapterHost: HttpAdapterHost) {}

    catch(exception: unknown, host: ArgumentsHost): void {
        const http = host.switchToHttp();
        const request = http.getRequest<IncomingMessage & { id?: unknown }>();
        const response = http.getResponse<ServerResponse>();
        // A request that fails before the logging middleware has no ID yet.
        const id =
            typeof request.id === 'string' ? request.id : requestId(request, response);

        const status =
            exception instanceof HttpException
                ? exception.getStatus()
                : (clientStatus(exception) ?? HttpStatus.INTERNAL_SERVER_ERROR);
        const body: ApiError = { ...this.describe(exception, status), requestId: id };
        this.adapterHost.httpAdapter.reply(response, body, status);
    }

    private describe(exception: unknown, status: number): Omit<ApiError, 'requestId'> {
        if (status < 500 && !(exception instanceof HttpException)) {
            return {
                code: CODES[status] ?? 'error',
                message: (exception as Error).message,
            };
        }
        if (!(exception instanceof HttpException)) {
            // The cause goes to the log only: it may name tables, hosts or queries.
            this.logger.error(exception);
            return { code: 'internal_error', message: 'Something went wrong' };
        }
        const payload = exception.getResponse();
        const known = (typeof payload === 'object' ? payload : {}) as {
            code?: unknown;
            details?: unknown;
        };
        return {
            code:
                typeof known.code === 'string' ? known.code : (CODES[status] ?? 'error'),
            message: exception.message,
            ...(known.details !== undefined && { details: known.details }),
        };
    }
}
