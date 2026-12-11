import { SetMetadata } from '@nestjs/common';

/** Marks a handler/controller as exempt from the default-deny access guard. */
export const IS_PUBLIC_KEY = 'isPublic';

export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
