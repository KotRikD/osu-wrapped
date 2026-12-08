import { BadRequestException, Injectable, type PipeTransform } from '@nestjs/common';

export interface SafeParseSchema<T> {
    safeParse(
        input: unknown
    ): { success: true; data: T } | { success: false; error: { issues: unknown[] } };
}

@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
    constructor(private readonly schema: SafeParseSchema<T>) {}

    transform(value: unknown): T {
        const parsed = this.schema.safeParse(value);
        if (!parsed.success) {
            throw new BadRequestException({
                message: 'Validation failed',
                issues: parsed.error.issues
            });
        }
        return parsed.data;
    }
}
