import type { AddressInfo } from 'node:net';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import cookieParser from 'cookie-parser';
import { AuthModule } from '../../auth/auth.module';
import type { LoginResponse } from '../../auth/auth.types';
import { CategoriesModule } from '../../categories/categories.module';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { PrismaModule } from '../../prisma/prisma.module';
import { PrismaService } from '../../prisma/prisma.service';
import type { ProductResponse } from '../../products/product.mapper';
import { ProductsModule } from '../../products/products.module';
import type {
  DeleteProductResponse,
  PaginatedProductsResponse,
} from '../../products/products.service';

const TEST_JWT_SECRET =
  'test-only-products-http-jwt-secret-minimum-32-chars-ok';
const STRICT_UTC_ISO_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

interface InMemoryUser {
  id: number;
  email: string;
  passwordHash: string;
  role: Role;
}

interface InMemoryCategory {
  id: number;
  code: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemorySubCategory {
  id: number;
  code: string;
  name: string;
  categoryId: number;
  createdAt: Date;
  updatedAt: Date;
}

interface InMemoryProduct {
  id: number;
  sourceId: number | null;
  upcDescription: string;
  upcCode: string;
  subCategoryId: number;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
}

interface HydratedSubCategory extends InMemorySubCategory {
  category: InMemoryCategory;
}

interface HydratedProduct extends InMemoryProduct {
  subCategory: HydratedSubCategory;
}

interface ProductCreateData {
  upcDescription: string;
  upcCode: string;
  subCategoryId: number;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
}

interface ProductCreateInput {
  data: ProductCreateData;
}

interface WhereId {
  id: number;
}

interface ProductUpdateInput {
  where: WhereId;
  data: Partial<Omit<InMemoryProduct, 'id' | 'sourceId'>>;
}

interface StringContainsFilter {
  contains: string;
  mode?: string;
}

interface ProductOrClause {
  upcDescription?: StringContainsFilter;
  upcCode?: StringContainsFilter;
}

interface CategoryCodeFilter {
  code?: string;
}

interface ProductSubCategoryFilter {
  code?: string;
  category?: CategoryCodeFilter;
}

interface ProductWhereFilter {
  OR?: ProductOrClause[];
  subCategory?: ProductSubCategoryFilter;
}

function getSetCookies(headers: Headers): string[] {
  const maybeHeaders = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof maybeHeaders.getSetCookie === 'function') {
    return maybeHeaders.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookieHeader(headers: Headers): string {
  return getSetCookies(headers)
    .map((header) => header.split(';')[0]?.trim() ?? '')
    .filter((pair) => pair.length > 0)
    .join('; ');
}

describe('Categories + Products CRUD + RBAC (HTTP + DI)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let originalJwtSecret: string | undefined;
  let originalNodeEnv: string | undefined;

  let adminCookie = '';
  let managerCookie = '';

  const baseTimestamp = new Date('2026-01-01T00:00:00.000Z');
  const categories: InMemoryCategory[] = [
    {
      id: 1,
      code: 'BEV',
      name: 'Beverages',
      createdAt: baseTimestamp,
      updatedAt: baseTimestamp,
    },
    {
      id: 2,
      code: 'SNK',
      name: 'Snacks',
      createdAt: baseTimestamp,
      updatedAt: baseTimestamp,
    },
  ];
  const subCategories: InMemorySubCategory[] = [
    {
      id: 10,
      code: 'SODA',
      name: 'Soda',
      categoryId: 1,
      createdAt: baseTimestamp,
      updatedAt: baseTimestamp,
    },
    {
      id: 11,
      code: 'JUICE',
      name: 'Juice',
      categoryId: 1,
      createdAt: baseTimestamp,
      updatedAt: baseTimestamp,
    },
    {
      id: 20,
      code: 'CHIPS',
      name: 'Chips',
      categoryId: 2,
      createdAt: baseTimestamp,
      updatedAt: baseTimestamp,
    },
  ];
  const users: InMemoryUser[] = [];
  let products: InMemoryProduct[] = [];
  let nextProductId = 2;

  function hydrateProduct(record: InMemoryProduct): HydratedProduct {
    const subCategory = subCategories.find(
      (item) => item.id === record.subCategoryId,
    );
    if (!subCategory) {
      throw new Error(`Missing subCategory ${record.subCategoryId}`);
    }
    const category = categories.find(
      (item) => item.id === subCategory.categoryId,
    );
    if (!category) {
      throw new Error(`Missing category ${subCategory.categoryId}`);
    }
    return {
      ...record,
      subCategory: {
        ...subCategory,
        category,
      },
    };
  }

  function filterProducts(where?: ProductWhereFilter): HydratedProduct[] {
    return products
      .map(hydrateProduct)
      .filter((product) => {
        if (where?.OR && where.OR.length > 0) {
          const matchesOr = where.OR.some((clause) => {
            if (clause.upcDescription?.contains) {
              return product.upcDescription
                .toLowerCase()
                .includes(clause.upcDescription.contains.toLowerCase());
            }
            if (clause.upcCode?.contains) {
              return product.upcCode
                .toLowerCase()
                .includes(clause.upcCode.contains.toLowerCase());
            }
            return false;
          });
          if (!matchesOr) {
            return false;
          }
        }

        if (
          where?.subCategory?.code &&
          product.subCategory.code !== where.subCategory.code
        ) {
          return false;
        }

        if (
          where?.subCategory?.category?.code &&
          product.subCategory.category.code !== where.subCategory.category.code
        ) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        const dateDiff = b.updatedDate.getTime() - a.updatedDate.getTime();
        return dateDiff !== 0 ? dateDiff : b.id - a.id;
      });
  }

  function resetProducts(): void {
    nextProductId = 2;
    products = [
      {
        id: 1,
        sourceId: null,
        upcDescription: 'Sparkling Water 12oz',
        upcCode: '036000291452',
        subCategoryId: 10,
        dateAdded: new Date('2026-01-10T10:00:00.000Z'),
        updatedDate: new Date('2026-01-10T10:00:00.000Z'),
        addedBy: 'seed@prueba.local',
        modifiedBy: 'seed@prueba.local',
      },
    ];
  }

  beforeAll(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    originalNodeEnv = process.env.NODE_ENV;
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'test';

    const [adminHash, managerHash] = await Promise.all([
      hash('Admin123!', 4),
      hash('Manager123!', 4),
    ]);

    users.push(
      {
        id: 1,
        email: 'admin@prueba.local',
        passwordHash: adminHash,
        role: Role.admin,
      },
      {
        id: 2,
        email: 'manager@prueba.local',
        passwordHash: managerHash,
        role: Role.manager,
      },
    );

    resetProducts();

    const mockPrismaService = {
      user: {
        findUnique: jest.fn(
          async ({
            where,
          }: {
            where: { email?: string; id?: number };
          }): Promise<InMemoryUser | null> => {
            if (where.email !== undefined) {
              return users.find((user) => user.email === where.email) ?? null;
            }
            if (where.id !== undefined) {
              return users.find((user) => user.id === where.id) ?? null;
            }
            return null;
          },
        ),
      },
      category: {
        findMany: jest.fn(async () =>
          [...categories]
            .sort((a, b) => a.code.localeCompare(b.code))
            .map(({ id, code, name }) => ({ id, code, name })),
        ),
        findUnique: jest.fn(
          async ({ where }: { where: { code?: string; id?: number } }) => {
            const found = categories.find((item) =>
              where.code !== undefined
                ? item.code === where.code
                : item.id === where.id,
            );
            return found
              ? { id: found.id, code: found.code, name: found.name }
              : null;
          },
        ),
      },
      subCategory: {
        findMany: jest.fn(
          async ({ where }: { where?: { categoryId?: number } }) =>
            subCategories
              .filter(
                (item) =>
                  where?.categoryId === undefined ||
                  item.categoryId === where.categoryId,
              )
              .sort((a, b) => a.code.localeCompare(b.code))
              .map(({ id, code, name }) => ({ id, code, name })),
        ),
        findUnique: jest.fn(
          async ({ where }: { where: { code?: string; id?: number } }) => {
            const subCategory = subCategories.find((item) =>
              where.code !== undefined
                ? item.code === where.code
                : item.id === where.id,
            );
            if (!subCategory) {
              return null;
            }
            const category = categories.find(
              (cat) => cat.id === subCategory.categoryId,
            );
            if (!category) {
              return null;
            }
            return { ...subCategory, category };
          },
        ),
      },
      product: {
        findMany: jest.fn(
          async ({
            where,
            skip = 0,
            take = 50,
          }: {
            where?: ProductWhereFilter;
            skip?: number;
            take?: number;
          }) => filterProducts(where).slice(skip, skip + take),
        ),
        count: jest.fn(
          async ({ where }: { where?: ProductWhereFilter }) =>
            filterProducts(where).length,
        ),
        findUnique: jest.fn(
          async ({ where }: { where: { id?: number; upcCode?: string } }) => {
            const found = products.find((item) =>
              where.id !== undefined
                ? item.id === where.id
                : item.upcCode === where.upcCode,
            );
            return found ? hydrateProduct(found) : null;
          },
        ),
        create: jest.fn(async ({ data }: ProductCreateInput) => {
          if (products.some((item) => item.upcCode === data.upcCode)) {
            throw new Prisma.PrismaClientKnownRequestError(
              'Unique constraint failed on the fields: (`upcCode`)',
              { code: 'P2002', clientVersion: '6.19.3' },
            );
          }
          const created: InMemoryProduct = {
            id: nextProductId,
            sourceId: null,
            upcDescription: data.upcDescription,
            upcCode: data.upcCode,
            subCategoryId: data.subCategoryId,
            dateAdded: data.dateAdded,
            updatedDate: data.updatedDate,
            addedBy: data.addedBy,
            modifiedBy: data.modifiedBy,
          };
          nextProductId += 1;
          products.push(created);
          return hydrateProduct(created);
        }),
        update: jest.fn(async ({ where, data }: ProductUpdateInput) => {
          const index = products.findIndex((item) => item.id === where.id);
          if (index === -1) {
            throw new Prisma.PrismaClientKnownRequestError(
              'Record to update not found.',
              { code: 'P2025', clientVersion: '6.19.3' },
            );
          }
          const existing = products[index];
          if (
            data.upcCode !== undefined &&
            products.some(
              (item) => item.upcCode === data.upcCode && item.id !== where.id,
            )
          ) {
            throw new Prisma.PrismaClientKnownRequestError(
              'Unique constraint failed on the fields: (`upcCode`)',
              { code: 'P2002', clientVersion: '6.19.3' },
            );
          }
          const updated: InMemoryProduct = {
            ...existing,
            ...data,
          };
          products[index] = updated;
          return hydrateProduct(updated);
        }),
        delete: jest.fn(async ({ where }: { where: { id: number } }) => {
          const index = products.findIndex((item) => item.id === where.id);
          if (index === -1) {
            throw new Prisma.PrismaClientKnownRequestError(
              'Record to delete does not exist.',
              { code: 'P2025', clientVersion: '6.19.3' },
            );
          }
          const [deleted] = products.splice(index, 1);
          return deleted;
        }),
      },
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_SECRET: TEST_JWT_SECRET,
              JWT_EXPIRES_IN: '1h',
              NODE_ENV: 'test',
            }),
          ],
        }),
        PrismaModule,
        AuthModule,
        CategoriesModule,
        ProductsModule,
      ],
      providers: [
        {
          provide: APP_FILTER,
          useClass: AllExceptionsFilter,
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const adminLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@prueba.local',
        password: 'Admin123!',
      }),
    });
    const adminBody = (await adminLoginRes.json()) as LoginResponse;
    expect(adminBody.user.role).toBe(Role.admin);
    adminCookie = extractCookieHeader(adminLoginRes.headers);

    const managerLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'manager@prueba.local',
        password: 'Manager123!',
      }),
    });
    const managerBody = (await managerLoginRes.json()) as LoginResponse;
    expect(managerBody.user.role).toBe(Role.manager);
    managerCookie = extractCookieHeader(managerLoginRes.headers);
  });

  beforeEach(() => {
    resetProducts();
  });

  afterAll(async () => {
    await app?.close();

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }

    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  async function requestJson(
    path: string,
    options: RequestInit = {},
  ): Promise<{ status: number; body: unknown }> {
    const response = await fetch(`${baseUrl}${path}`, options);
    const body = (await response.json()) as unknown;
    return { status: response.status, body };
  }

  it('rejects unauthenticated GET /products and GET /categories with 401', async () => {
    const productsRes = await requestJson('/products');
    const categoriesRes = await requestJson('/categories');

    expect(productsRes.status).toBe(401);
    expect(categoriesRes.status).toBe(401);
  });

  it('validates mandatory fields on POST /products and PUT /products/:id', async () => {
    const invalidCreatePayloads: Array<Record<string, unknown>> = [
      {
        upcDescription: 'Missing UPC',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      },
      {
        upcDescription: 'Missing Category',
        upcCode: '012345678905',
        subCategoryCode: 'SODA',
      },
      {
        upcDescription: 'Missing SubCategory',
        upcCode: '012345678905',
        categoryCode: 'BEV',
      },
      {
        upcCode: '012345678905',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      },
    ];

    for (const payload of invalidCreatePayloads) {
      const res = await requestJson('/products', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(400);
    }

    const invalidUpdatePayloads: Array<Record<string, unknown>> = [
      {
        upcDescription: 'Missing UPC',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      },
      {
        upcDescription: 'Missing Category',
        upcCode: '012345678905',
        subCategoryCode: 'SODA',
      },
      {
        upcDescription: 'Missing SubCategory',
        upcCode: '012345678905',
        categoryCode: 'BEV',
      },
      {
        upcDescription: '',
        upcCode: '012345678905',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      },
    ];

    for (const payload of invalidUpdatePayloads) {
      const res = await requestJson('/products/1', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(400);
    }
  });

  it('rejects client-supplied audit fields or token in request body with 400', async () => {
    const basePayload = {
      upcDescription: 'Orange Juice 1L',
      upcCode: '012345678905',
      categoryCode: 'BEV',
      subCategoryCode: 'JUICE',
    };

    const forbiddenExtras: Array<Record<string, unknown>> = [
      { dateAdded: '2020-01-01T00:00:00Z' },
      { addedBy: 'spoofed@evil.local' },
      { updatedDate: '2020-01-01T00:00:00Z' },
      { modifiedBy: 'spoofed@evil.local' },
      { token: 'client-supplied-token' },
    ];

    for (const extra of forbiddenExtras) {
      const createRes = await requestJson('/products', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({ ...basePayload, ...extra }),
      });
      expect(createRes.status).toBe(400);

      const putRes = await requestJson('/products/1', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({ ...basePayload, ...extra }),
      });
      expect(putRes.status).toBe(400);
    }
  });

  it('rejects invalid UPC format and invalid UPC-A check digit with 400', async () => {
    const badUpcs = ['12345', '01234567890a', '012345678900'];

    for (const upcCode of badUpcs) {
      const res = await requestJson('/products', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: adminCookie,
        },
        body: JSON.stringify({
          upcDescription: 'Invalid UPC Product',
          upcCode,
          categoryCode: 'BEV',
          subCategoryCode: 'SODA',
        }),
      });
      expect(res.status).toBe(400);
    }
  });

  it('rejects SubCategory not belonging to selected Category with 400', async () => {
    const res = await requestJson('/products', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcDescription: 'Mismatched Category Soda',
        upcCode: '012345678905',
        categoryCode: 'SNK',
        subCategoryCode: 'SODA',
      }),
    });

    expect(res.status).toBe(400);
  });

  it('creates product preserving leading-zero UPC, UTC ISO-8601 dates, and server-derived audit fields, and returns 409 on duplicate UPC', async () => {
    const createRes = await requestJson('/products', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcDescription: '  Craft Cola 12oz  ',
        upcCode: '012345678905',
        categoryCode: 'bev',
        subCategoryCode: 'soda',
      }),
    });

    expect(createRes.status).toBe(201);
    const created = createRes.body as ProductResponse;
    expect(created).toMatchObject({
      id: 2,
      upcDescription: 'Craft Cola 12oz',
      upcCode: '012345678905',
      categoryCode: 'BEV',
      categoryName: 'Beverages',
      subCategoryCode: 'SODA',
      subCategoryName: 'Soda',
      addedBy: 'admin@prueba.local',
      modifiedBy: 'admin@prueba.local',
    });
    expect(created.dateAdded).toMatch(STRICT_UTC_ISO_REGEX);
    expect(created.updatedDate).toMatch(STRICT_UTC_ISO_REGEX);

    const duplicateRes = await requestJson('/products', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcDescription: 'Duplicate Cola',
        upcCode: '012345678905',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      }),
    });
    expect(duplicateRes.status).toBe(409);
  });

  it('updates product via PUT and PATCH preserving addedBy/dateAdded and returning 404 for unknown ID', async () => {
    const putRes = await requestJson('/products/1', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcDescription: 'Sparkling Water Lime 12oz',
        upcCode: '010433218194',
        categoryCode: 'BEV',
        subCategoryCode: 'JUICE',
      }),
    });

    expect(putRes.status).toBe(200);
    const putBody = putRes.body as ProductResponse;
    expect(putBody.upcDescription).toBe('Sparkling Water Lime 12oz');
    expect(putBody.upcCode).toBe('010433218194');
    expect(putBody.subCategoryCode).toBe('JUICE');
    expect(putBody.addedBy).toBe('seed@prueba.local');
    expect(putBody.dateAdded).toBe('2026-01-10T10:00:00Z');
    expect(putBody.modifiedBy).toBe('admin@prueba.local');
    expect(putBody.updatedDate).toMatch(STRICT_UTC_ISO_REGEX);
    expect(putBody.updatedDate).not.toBe('2026-01-10T10:00:00Z');

    const patchRes = await requestJson('/products/1', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcCode: '012345678905',
        categoryCode: 'SNK',
        subCategoryCode: 'CHIPS',
      }),
    });

    expect(patchRes.status).toBe(200);
    const patchBody = patchRes.body as ProductResponse;
    expect(patchBody.upcDescription).toBe('Sparkling Water Lime 12oz');
    expect(patchBody.upcCode).toBe('012345678905');
    expect(patchBody.categoryCode).toBe('SNK');
    expect(patchBody.subCategoryCode).toBe('CHIPS');
    expect(patchBody.addedBy).toBe('seed@prueba.local');
    expect(patchBody.dateAdded).toBe('2026-01-10T10:00:00Z');
    expect(patchBody.modifiedBy).toBe('admin@prueba.local');
    expect(patchBody.updatedDate).toMatch(STRICT_UTC_ISO_REGEX);
    expect(patchBody.updatedDate).not.toBe('2026-01-10T10:00:00Z');

    const notFoundPut = await requestJson('/products/9999', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcDescription: 'Missing',
        upcCode: '012345678905',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      }),
    });
    expect(notFoundPut.status).toBe(404);

    const notFoundPatch = await requestJson('/products/9999', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: adminCookie,
      },
      body: JSON.stringify({
        upcCode: '012345678905',
        categoryCode: 'BEV',
        subCategoryCode: 'SODA',
      }),
    });
    expect(notFoundPatch.status).toBe(404);
  });

  it('deletes via DELETE /products/:id and rejects GET /products/:id/delete PO trap with 404', async () => {
    const trapRes = await requestJson('/products/1/delete', {
      headers: { cookie: adminCookie },
    });
    expect(trapRes.status).toBe(404);

    const deleteRes = await requestJson('/products/1', {
      method: 'DELETE',
      headers: { cookie: adminCookie },
    });
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body as DeleteProductResponse).toEqual({
      deleted: true,
      id: 1,
    });

    const afterDeleteGet = await requestJson('/products/1', {
      headers: { cookie: adminCookie },
    });
    expect(afterDeleteGet.status).toBe(404);
  });

  it('enforces HU-04 role permissions for manager (read 200, write 403)', async () => {
    const listRes = await requestJson('/products', {
      headers: { cookie: managerCookie },
    });
    expect(listRes.status).toBe(200);
    const paginated = listRes.body as PaginatedProductsResponse;
    expect(paginated.items).toHaveLength(1);

    const getOneRes = await requestJson('/products/1', {
      headers: { cookie: managerCookie },
    });
    expect(getOneRes.status).toBe(200);

    const categoriesRes = await requestJson('/categories', {
      headers: { cookie: managerCookie },
    });
    expect(categoriesRes.status).toBe(200);

    const subCategoriesRes = await requestJson('/categories/BEV/subcategories', {
      headers: { cookie: managerCookie },
    });
    expect(subCategoriesRes.status).toBe(200);

    const validBody = JSON.stringify({
      upcDescription: 'Manager Forbidden Write',
      upcCode: '012345678905',
      categoryCode: 'BEV',
      subCategoryCode: 'SODA',
    });

    const postRes = await requestJson('/products', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: managerCookie,
      },
      body: validBody,
    });
    expect(postRes.status).toBe(403);

    const putRes = await requestJson('/products/1', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        cookie: managerCookie,
      },
      body: validBody,
    });
    expect(putRes.status).toBe(403);

    const patchRes = await requestJson('/products/1', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: managerCookie,
      },
      body: validBody,
    });
    expect(patchRes.status).toBe(403);

    const deleteRes = await requestJson('/products/1', {
      method: 'DELETE',
      headers: { cookie: managerCookie },
    });
    expect(deleteRes.status).toBe(403);
  });
});
