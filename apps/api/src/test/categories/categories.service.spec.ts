import { NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from '../../categories/categories.service';

describe('CategoriesService', () => {
  let service: CategoriesService;
  let categoryFindManyMock: jest.Mock;
  let categoryFindUniqueMock: jest.Mock;
  let subCategoryFindManyMock: jest.Mock;

  beforeEach(async () => {
    categoryFindManyMock = jest.fn();
    categoryFindUniqueMock = jest.fn();
    subCategoryFindManyMock = jest.fn();

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: PrismaService,
          useValue: {
            category: {
              findMany: categoryFindManyMock,
              findUnique: categoryFindUniqueMock,
            },
            subCategory: {
              findMany: subCategoryFindManyMock,
            },
          },
        },
      ],
    }).compile();

    service = moduleRef.get<CategoriesService>(CategoriesService);
  });

  it('lists all categories ordered by code ascending', async () => {
    const categories = [
      { id: 1, code: 'APP', name: 'Apparel' },
      { id: 2, code: 'ELEC', name: 'Electronics' },
    ];
    categoryFindManyMock.mockResolvedValue(categories);

    const result = await service.findAll();

    expect(categoryFindManyMock).toHaveBeenCalledWith({
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true },
    });
    expect(result).toEqual(categories);
  });

  it('lists subcategories for a valid category while normalizing categoryCode case and whitespace', async () => {
    categoryFindUniqueMock.mockResolvedValue({ id: 2, code: 'ELEC' });
    subCategoryFindManyMock.mockResolvedValue([
      { id: 10, code: 'AUD', name: 'Audio' },
      { id: 11, code: 'MOB', name: 'Mobile' },
    ]);

    const result = await service.findSubCategoriesByCategoryCode('  elec ');

    expect(categoryFindUniqueMock).toHaveBeenCalledWith({
      where: { code: 'ELEC' },
      select: { id: true, code: true },
    });
    expect(subCategoryFindManyMock).toHaveBeenCalledWith({
      where: { categoryId: 2 },
      orderBy: { code: 'asc' },
      select: { id: true, code: true, name: true },
    });
    expect(result).toEqual([
      { id: 10, code: 'AUD', name: 'Audio', categoryCode: 'ELEC' },
      { id: 11, code: 'MOB', name: 'Mobile', categoryCode: 'ELEC' },
    ]);
  });

  it('throws NotFoundException when listing subcategories for an unknown category', async () => {
    categoryFindUniqueMock.mockResolvedValue(null);

    await expect(
      service.findSubCategoriesByCategoryCode('unknown'),
    ).rejects.toThrow(NotFoundException);
    expect(subCategoryFindManyMock).not.toHaveBeenCalled();
  });
});
