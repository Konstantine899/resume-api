import { SetMetadata } from '@nestjs/common';

/** Any valid role is enough — narrower than the admin-only default. */
export const IS_AUTHENTICATED_KEY = 'isAuthenticated';

export const Authenticated = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_AUTHENTICATED_KEY, true);
