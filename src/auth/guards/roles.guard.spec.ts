// Only the metadata on these methods is read, they are never called.
/* oxlint-disable typescript/unbound-method */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

@Roles('DIR')
class DirectorRoutes {
  inherited() {}

  @Roles('DIR', 'EMP')
  shared() {}
}

class UnlabelledRoutes {
  open() {}
}

const context = (controller: any, handler: () => void, role?: string) =>
  ({
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined }),
    }),
  }) as unknown as ExecutionContext;

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  const { inherited, shared } = DirectorRoutes.prototype;

  it('allows only the listed roles', () => {
    expect(guard.canActivate(context(DirectorRoutes, inherited, 'DIR'))).toBe(
      true,
    );
    expect(() =>
      guard.canActivate(context(DirectorRoutes, inherited, 'EMP')),
    ).toThrow(ForbiddenException);
  });

  it('lets the method override the controller', () => {
    expect(guard.canActivate(context(DirectorRoutes, shared, 'EMP'))).toBe(
      true,
    );
  });

  it('refuses without a user or without @Roles', () => {
    const { open } = UnlabelledRoutes.prototype;
    expect(() => guard.canActivate(context(DirectorRoutes, inherited))).toThrow(
      ForbiddenException,
    );
    expect(() =>
      guard.canActivate(context(UnlabelledRoutes, open, 'DIR')),
    ).toThrow(ForbiddenException);
  });
});
