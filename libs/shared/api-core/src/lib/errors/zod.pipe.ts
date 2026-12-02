import { HttpStatus, type PipeTransform } from '@nestjs/common';
import type { ValidationIssue } from '@opspilot/shared/contracts';
import { z } from 'zod';
import { ApiException } from './api-exception';

/** Validates a body, query or parameter against its contract. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
    constructor(private readonly schema: T) {}

    transform(value: unknown): z.output<T> {
        const parsed = this.schema.safeParse(value ?? {});
        if (parsed.success) return parsed.data;
        const details: ValidationIssue[] = parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
        }));
        throw new ApiException(
            HttpStatus.BAD_REQUEST,
            'validation_failed',
            'The request is not valid',
            details,
        );
    }
}
