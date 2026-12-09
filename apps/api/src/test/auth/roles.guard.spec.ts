import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { ROLES_KEY, Roles } from '../../auth/roles.decorator';
import { RolesGuard } from '../../auth/roles.guard';

class TestController {
  @Roles(Role.admin)
  adminOnly(): void {}

  @Roles(Role.admin, Role.manager)
  adminOrManager(): void {}

  openToAuthenticated(): void {}
}

function createMockExecutionContext(
  handlerName: keyof TestController,
  user?: AuthenticatedUser,
): ExecutionContext {
  const controller = new TestController();
  const handler = controller[handlerName];

  return {
    getHandler: () => handler,
    getClass: () => TestController,
    switchToHttp: () => ({
      getRequest: () => ({ user }),
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  it('allows admin when @Roles(Role.admin) is required', () => {
    const context = createMockExecutionContext('adminOnly', {
      id: 1,
      email: 'admin@prueba.local',
      role: Role.admin,
    });

    expect(reflector.get(ROLES_KEY, context.getHandler())).toEqual([Role.admin]);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects manager with ForbiddenException (403) when @Roles(Role.admin) is required', () => {
    const context = createMockExecutionContext('adminOnly', {
      id: 2,
      email: 'manager@prueba.local',
      role: Role.manager,
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    try {
      guard.canActivate(context);
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getStatus()).toBe(403);
      expect((error as ForbiddenException).message).toBe(
        'Insufficient permissions',
      );
    }
  });

  it('allows both admin and manager on @Roles(Role.admin, Role.manager)', () => {
    const adminContext = createMockExecutionContext('adminOrManager', {
      id: 1,
      email: 'admin@prueba.local',
      role: Role.admin,
    });
    const managerContext = createMockExecutionContext('adminOrManager', {
      id: 2,
      email: 'manager@prueba.local',
      role: Role.manager,
    });

    expect(guard.canActivate(adminContext)).toBe(true);
    expect(guard.canActivate(managerContext)).toBe(true);
  });

  it('rejects missing user with ForbiddenException when roles are required', () => {
    const context = createMockExecutionContext('adminOrManager', undefined);

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('allows request when no @Roles metadata is present', () => {
    const context = createMockExecutionContext('openToAuthenticated', undefined);

    expect(guard.canActivate(context)).toBe(true);
  });
});
