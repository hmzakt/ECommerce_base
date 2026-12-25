import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { authenticate, authorize } from '../../src/common/middleware/auth.js';
import { Roles } from '../../src/common/constants/index.js';
import { generateAccessToken } from '../../src/common/utils/crypto.js';
import { ErrorCodes } from '../../src/common/errors/errorCodes.js';

describe('Admin RBAC & Security Middleware Verification', () => {
  it('authenticate rejects requests with no Authorization header (401)', () => {
    const req = { headers: {} };
    let capturedError = null;

    authenticate(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError, 'Expected authenticate to return an error');
    assert.equal(capturedError.statusCode, 401);
    assert.equal(capturedError.code, ErrorCodes.TOKEN_MISSING);
    assert.equal(req.user, undefined);
  });

  it('authenticate rejects invalid token signature or malformed token (401)', () => {
    const req = { headers: { authorization: 'Bearer invalid.fake.token' } };
    let capturedError = null;

    authenticate(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.equal(capturedError.statusCode, 401);
    assert.equal(capturedError.code, ErrorCodes.TOKEN_INVALID);
    assert.equal(req.user, undefined);
  });

  it('authorize rejects when authenticate has not run or req.user is absent', () => {
    const req = {};
    const middleware = authorize(Roles.ADMIN, Roles.SUPER_ADMIN);
    let capturedError = null;

    middleware(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.equal(capturedError.statusCode, 500);
  });

  it('authorize strictly FORBIDS CUSTOMER role from accessing admin resources (403)', () => {
    const req = {
      user: {
        userId: 'customer-uuid-1234',
        role: Roles.CUSTOMER,
      },
    };

    const middleware = authorize(Roles.ADMIN, Roles.SUPER_ADMIN);
    let capturedError = null;

    middleware(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError, 'Expected authorize to block CUSTOMER');
    assert.equal(capturedError.statusCode, 403);
    assert.equal(capturedError.code, ErrorCodes.INSUFFICIENT_PERMISSIONS);
    assert.match(capturedError.message, /do not have permission/i);
  });

  it('authorize ALLOWS ADMIN role to access admin resources (200 / next)', () => {
    const req = {
      user: {
        userId: 'admin-uuid-5678',
        role: Roles.ADMIN,
      },
    };

    const middleware = authorize(Roles.ADMIN, Roles.SUPER_ADMIN);
    let capturedError = null;
    let nextCalled = false;

    middleware(req, {}, (err) => {
      capturedError = err;
      nextCalled = true;
    });

    assert.equal(capturedError, undefined);
    assert.equal(nextCalled, true);
  });

  it('authorize ALLOWS SUPER_ADMIN role to access admin resources (200 / next)', () => {
    const req = {
      user: {
        userId: 'super-admin-uuid-9999',
        role: Roles.SUPER_ADMIN,
      },
    };

    const middleware = authorize(Roles.ADMIN, Roles.SUPER_ADMIN);
    let capturedError = null;
    let nextCalled = false;

    middleware(req, {}, (err) => {
      capturedError = err;
      nextCalled = true;
    });

    assert.equal(capturedError, undefined);
    assert.equal(nextCalled, true);
  });

  it('End-to-End JWT Auth + Authorization pipeline rejects customer and permits admin', () => {
    const customerToken = generateAccessToken({ userId: 'cust-1', role: Roles.CUSTOMER });
    const adminToken = generateAccessToken({ userId: 'admin-1', role: Roles.ADMIN });

    // 1. Customer Token Flow
    const customerReq = { headers: { authorization: `Bearer ${customerToken}` } };
    let customerError = null;

    authenticate(customerReq, {}, (authErr) => {
      if (authErr) customerError = authErr;
      else {
        authorize(Roles.ADMIN, Roles.SUPER_ADMIN)(customerReq, {}, (rbacErr) => {
          customerError = rbacErr;
        });
      }
    });

    assert.ok(customerError);
    assert.equal(customerError.statusCode, 403);
    assert.equal(customerError.code, ErrorCodes.INSUFFICIENT_PERMISSIONS);

    // 2. Admin Token Flow
    const adminReq = { headers: { authorization: `Bearer ${adminToken}` } };
    let adminError = null;
    let adminAllowed = false;

    authenticate(adminReq, {}, (authErr) => {
      if (authErr) adminError = authErr;
      else {
        authorize(Roles.ADMIN, Roles.SUPER_ADMIN)(adminReq, {}, (rbacErr) => {
          adminError = rbacErr;
          adminAllowed = true;
        });
      }
    });

    assert.equal(adminError, undefined);
    assert.equal(adminAllowed, true);
  });
});

