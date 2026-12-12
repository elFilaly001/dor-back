import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../generated/prisma/enums';

export const ROLES_KEY = 'roles';

// The roles allowed on a route or a whole controller.
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
