import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { PrismaService } from '../../prisma/prisma.service';
import { ProductsService } from '../../products/products.service';

interface MockProductRecord {
  id: number;
  sourceId: number | null;
  upcDescription: string;
  upcCode: string;
  subCategoryId: number;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
  subCategory: {
    id: number;
    code: string;
    name: string;
    categoryId: number;
    createdAt: Date;
    updatedAt: Date;
    category: {
      id: number;
      code: string;
      name: string;
      createdAt: Date;
      updatedAt: Date;
    };
  };
}

function buildProductRecord(
  overrides: Partial<MockProductRecord> = {},
): MockProductRecord {
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: 1,
    sourceId: null,
    upcDescription: 'Wireless Headphones',
    upcCode: '010433218194',
    subCategoryId: 10,
    dateAdded: new Date('2026-01-10T12:30:45.678Z'),
    updatedDate: new Date('2026-01-11T08:15:20.999Z'),
    addedBy: 'admin@prueba.local',
    modifiedBy: 'admin@prueba.local',
    subCategory: {
      id: 10,
      code: 'AUD',
      name: 'Audio',
      categoryId: 2,
      createdAt,
      updatedAt: createdAt,
      category: {
        id: 2,
        code: 'ELEC',
        name: 'Electronics',
        createdAt,
        updatedAt: createdAt,
      },
    },
    ...overrides,
  };
}

const ADMIN_USER: AuthenticatedUser = {
  id: 1,
  email: 'admin@prueba.local',
  role: Role.admin,
};

const SECOND_ADMIN_USER: AuthenticatedUser = {
  id: 3,
  email: 'editor@prueba.local',
  role: Role.admin,
};

describe('ProductsService', () => {
  let service: ProductsService;
  let productFindManyMock: jest.Mock;
  let productCountMock: jest.Mock;
  let productFindUniqueMock: jest.Mock;
  let productCreateMock: jest.Mock;
  let productUpdateMock: jest.Mock;
  let productDeleteMock: jest.Mock;
  let subCategoryFindUniqueMock: jest.Mock;

  beforeEach(async () => {
    productFindManyMock = jest.fn();
    productCountMock = jest.fn();
    productFindUniqueMock = jest.fn();
    productCreateMock = jest.fn();
    productUpdateMock = jest.fn();
    productDeleteMock = jest.fn();
    subCategoryFindUniqueMock = jest.fn();

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        {
          provide: PrismaService,
          useValue: {
            product: {
              findMany: productFindManyMock,
              count: productCountMock,
              findUnique: productFindUniqueMock,
              create: productCreateMock,
              update: productUpdateMock,
              delete: productDeleteMock,
            },
            subCategory: {
              findUnique: subCategoryFindUniqueMock,
            },
          },
        },
      ],
    }).compile();

    service = moduleRef.get<ProductsService>(ProductsService);
  });

  describe('findAll', () => {
    it('returns paginated products with filters and strict UTC ISO dates without milliseconds', async () => {
      const record = buildProductRecord();
      productFindManyMock.mockResolvedValue([record]);
      productCountMock.mockResolvedValue(21);

      const result = await service.findAll({
        search: '  Headphones ',
        categoryCode: ' elec ',
        subCategoryCode: ' aud ',
        page: 2,
        limit: 10,
      });

      expect(productFindManyMock).toHaveBeenCalledWith({
        where: {
          OR: [
            { upcDescription: { contains: 'Headphones', mode: 'insensitive' } },
            { upcCode: { contains: 'Headphones', mode: 'insensitive' } },
          ],
          subCategory: {
            code: 'AUD',
            category: { code: 'ELEC' },
          },
        },
        include: {
          subCategory: {
            include: { category: true },
          },
        },
        orderBy: [{ updatedDate: 'desc' }, { id: 'desc' }],
        skip: 10,
        take: 10,
      });
      expect(productCountMock).toHaveBeenCalledWith({
        where: {
          OR: [
            { upcDescription: { contains: 'Headphones', mode: 'insensitive' } },
            { upcCode: { contains: 'Headphones', mode: 'insensitive' } },
          ],
          subCategory: {
            code: 'AUD',
            category: { code: 'ELEC' },
          },
        },
      });
      expect(result).toEqual({
        items: [
          {
            id: 1,
            upcDescription: 'Wireless Headphones',
            upcCode: '010433218194',
            categoryCode: 'ELEC',
            categoryName: 'Electronics',
            subCategoryCode: 'AUD',
            subCategoryName: 'Audio',
            dateAdded: '2026-01-10T12:30:45Z',
            updatedDate: '2026-01-11T08:15:20Z',
            addedBy: 'admin@prueba.local',
            modifiedBy: 'admin@prueba.local',
          },
        ],
        meta: {
          total: 21,
          page: 2,
          limit: 10,
          totalPages: 3,
        },
      });
    });
  });

  describe('findOne', () => {
    it('returns mapped product when found', async () => {
      productFindUniqueMock.mockResolvedValue(buildProductRecord({ id: 7 }));

      const result = await service.findOne(7);

      expect(productFindUniqueMock).toHaveBeenCalledWith({
        where: { id: 7 },
        include: {
          subCategory: {
            include: { category: true },
          },
        },
      });
      expect(result.id).toBe(7);
      expect(result.upcCode).toBe('010433218194');
      expect(result.dateAdded).toBe('2026-01-10T12:30:45Z');
    });

    it('throws NotFoundException when product does not exist', async () => {
      productFindUniqueMock.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('creates product with server-derived audit fields and preserves leading-zero UPC', async () => {
      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });
      productFindUniqueMock.mockResolvedValue(null);
      productCreateMock.mockImplementation(
        async (args: { data: Record<string, unknown> }) =>
          buildProductRecord({
            id: 42,
            upcDescription: args.data.upcDescription as string,
            upcCode: args.data.upcCode as string,
            dateAdded: args.data.dateAdded as Date,
            updatedDate: args.data.updatedDate as Date,
            addedBy: args.data.addedBy as string,
            modifiedBy: args.data.modifiedBy as string,
          }),
      );

      const result = await service.create(
        {
          upcDescription: '  Studio Monitor  ',
          upcCode: ' 010433218194 ',
          categoryCode: ' elec ',
          subCategoryCode: ' aud ',
        },
        ADMIN_USER,
      );

      expect(productCreateMock).toHaveBeenCalledTimes(1);
      const createArgs = productCreateMock.mock.calls[0][0] as {
        data: {
          upcDescription: string;
          upcCode: string;
          subCategoryId: number;
          dateAdded: Date;
          updatedDate: Date;
          addedBy: string;
          modifiedBy: string;
        };
      };
      expect(createArgs.data.upcDescription).toBe('Studio Monitor');
      expect(createArgs.data.upcCode).toBe('010433218194');
      expect(createArgs.data.subCategoryId).toBe(10);
      expect(createArgs.data.addedBy).toBe('admin@prueba.local');
      expect(createArgs.data.modifiedBy).toBe('admin@prueba.local');
      expect(createArgs.data.dateAdded).toBeInstanceOf(Date);
      expect(createArgs.data.updatedDate).toEqual(createArgs.data.dateAdded);
      expect(result.upcCode).toBe('010433218194');
      expect(result.addedBy).toBe('admin@prueba.local');
      expect(result.modifiedBy).toBe('admin@prueba.local');
    });

    it('rejects invalid UPC format with BadRequestException', async () => {
      await expect(
        service.create(
          {
            upcDescription: 'Bad Format',
            upcCode: '10433218194',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(productCreateMock).not.toHaveBeenCalled();
    });

    it('rejects invalid UPC-A check digit with BadRequestException', async () => {
      await expect(
        service.create(
          {
            upcDescription: 'Bad Check Digit',
            upcCode: '600133890832',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(productCreateMock).not.toHaveBeenCalled();
    });

    it('rejects whitespace-only upcDescription with BadRequestException', async () => {
      await expect(
        service.create(
          {
            upcDescription: '   ',
            upcCode: '010433218194',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(productCreateMock).not.toHaveBeenCalled();
    });

    it('rejects subcategory mismatch or missing subcategory with BadRequestException', async () => {
      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });

      await expect(
        service.create(
          {
            upcDescription: 'Mismatched Product',
            upcCode: '010433218194',
            categoryCode: 'APP',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'SubCategory does not exist or does not belong to the selected Category',
        ),
      );
      expect(productCreateMock).not.toHaveBeenCalled();
    });

    it('throws ConflictException when duplicate UpcCode already exists', async () => {
      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });
      productFindUniqueMock.mockResolvedValue({ id: 99 });

      await expect(
        service.create(
          {
            upcDescription: 'Duplicate Product',
            upcCode: '010433218194',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(
        new ConflictException('A product with this UpcCode already exists'),
      );
      expect(productCreateMock).not.toHaveBeenCalled();
    });

    it('maps Prisma P2002 unique constraint error to ConflictException on create race', async () => {
      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });
      productFindUniqueMock.mockResolvedValue(null);
      productCreateMock.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique violation', {
          code: 'P2002',
          clientVersion: '6.16.0',
        }),
      );

      await expect(
        service.create(
          {
            upcDescription: 'Raced Product',
            upcCode: '010433218194',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(
        new ConflictException('A product with this UpcCode already exists'),
      );
    });
  });

  describe('update', () => {
    it('updates product while preserving addedBy and dateAdded and updating modifiedBy and updatedDate', async () => {
      const originalDateAdded = new Date('2026-01-10T12:30:45.000Z');
      productFindUniqueMock
        .mockResolvedValueOnce({
          id: 5,
          upcDescription: 'Old Name',
        })
        .mockResolvedValueOnce({ id: 5 });

      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });

      productUpdateMock.mockImplementation(
        async (args: { data: Record<string, unknown> }) =>
          buildProductRecord({
            id: 5,
            upcDescription: args.data.upcDescription as string,
            upcCode: args.data.upcCode as string,
            dateAdded: originalDateAdded,
            updatedDate: args.data.updatedDate as Date,
            addedBy: 'admin@prueba.local',
            modifiedBy: args.data.modifiedBy as string,
          }),
      );

      const result = await service.update(
        5,
        {
          upcDescription: '  Updated Speaker  ',
          upcCode: '863794026546',
          categoryCode: ' elec ',
          subCategoryCode: ' aud ',
        },
        SECOND_ADMIN_USER,
      );

      expect(productUpdateMock).toHaveBeenCalledTimes(1);
      const updateArgs = productUpdateMock.mock.calls[0][0] as {
        where: { id: number };
        data: Record<string, unknown>;
      };
      expect(updateArgs.where).toEqual({ id: 5 });
      expect(updateArgs.data.upcDescription).toBe('Updated Speaker');
      expect(updateArgs.data.upcCode).toBe('863794026546');
      expect(updateArgs.data.modifiedBy).toBe('editor@prueba.local');
      expect(updateArgs.data.updatedDate).toBeInstanceOf(Date);
      expect(updateArgs.data.dateAdded).toBeUndefined();
      expect(updateArgs.data.addedBy).toBeUndefined();
      expect(result.addedBy).toBe('admin@prueba.local');
      expect(result.dateAdded).toBe('2026-01-10T12:30:45Z');
      expect(result.modifiedBy).toBe('editor@prueba.local');
    });

    it('preserves existing upcDescription on PATCH when upcDescription is omitted', async () => {
      productFindUniqueMock
        .mockResolvedValueOnce({
          id: 5,
          upcDescription: 'Existing Description',
        })
        .mockResolvedValueOnce(null);

      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });

      productUpdateMock.mockImplementation(
        async (args: { data: Record<string, unknown> }) =>
          buildProductRecord({
            id: 5,
            upcDescription: args.data.upcDescription as string,
            upcCode: args.data.upcCode as string,
            modifiedBy: args.data.modifiedBy as string,
          }),
      );

      const result = await service.update(
        5,
        {
          upcCode: '863794026546',
          categoryCode: 'ELEC',
          subCategoryCode: 'AUD',
        },
        SECOND_ADMIN_USER,
      );

      const updateArgs = productUpdateMock.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(updateArgs.data.upcDescription).toBe('Existing Description');
      expect(result.upcDescription).toBe('Existing Description');
    });

    it('throws NotFoundException when updating a nonexistent product', async () => {
      productFindUniqueMock.mockResolvedValue(null);

      await expect(
        service.update(
          999,
          {
            upcDescription: 'Missing',
            upcCode: '863794026546',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(productUpdateMock).not.toHaveBeenCalled();
    });

    it('throws ConflictException when updated UpcCode belongs to another product', async () => {
      productFindUniqueMock
        .mockResolvedValueOnce({
          id: 5,
          upcDescription: 'Existing',
        })
        .mockResolvedValueOnce({ id: 88 });

      subCategoryFindUniqueMock.mockResolvedValue({
        id: 10,
        code: 'AUD',
        name: 'Audio',
        category: { id: 2, code: 'ELEC', name: 'Electronics' },
      });

      await expect(
        service.update(
          5,
          {
            upcDescription: 'Updated',
            upcCode: '863794026546',
            categoryCode: 'ELEC',
            subCategoryCode: 'AUD',
          },
          ADMIN_USER,
        ),
      ).rejects.toThrow(
        new ConflictException('A product with this UpcCode already exists'),
      );
      expect(productUpdateMock).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes an existing product and returns deleted summary', async () => {
      productFindUniqueMock.mockResolvedValue({ id: 12 });
      productDeleteMock.mockResolvedValue({ id: 12 });

      const result = await service.remove(12);

      expect(productFindUniqueMock).toHaveBeenCalledWith({
        where: { id: 12 },
        select: { id: true },
      });
      expect(productDeleteMock).toHaveBeenCalledWith({ where: { id: 12 } });
      expect(result).toEqual({ deleted: true, id: 12 });
    });

    it('throws NotFoundException when removing a nonexistent product', async () => {
      productFindUniqueMock.mockResolvedValue(null);

      await expect(service.remove(404)).rejects.toThrow(NotFoundException);
      expect(productDeleteMock).not.toHaveBeenCalled();
    });
  });
});
