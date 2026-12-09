import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient, Role } from '@prisma/client';
import { hash } from 'bcryptjs';
import { parseProductsCsv } from '../src/common/import/csv-import';

const DEV_FALLBACK_DATABASE_URL =
  'postgresql://prueba:prueba123@localhost:5432/productos_upc';

const BCRYPT_SALT_ROUNDS = 10;

const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
  BEB: 'Bebidas',
  LAC: 'Lácteos',
  SNK: 'Snacks',
  LIM: 'Limpieza',
  PAN: 'Panadería',
};

const SUBCATEGORY_DISPLAY_NAMES: Record<string, string> = {
  'BEB-AGU': 'Aguas',
  'BEB-ENE': 'Bebidas Energizantes',
  'BEB-GAS': 'Gaseosas',
  'BEB-JUG': 'Jugos y Néctares',
  'LAC-LEC': 'Leches',
  'LAC-QUE': 'Quesos',
  'LAC-YOG': 'Yogures',
  'LIM-DES': 'Desinfectantes y Cloro',
  'LIM-DET': 'Detergentes y Suavizantes',
  'LIM-PAP': 'Papel y Servilletas',
  'PAN-DUL': 'Pan Dulce y Repostería',
  'PAN-MOL': 'Pan de Molde',
  'PAN-TOR': 'Tortillas y Tostadas',
  'SNK-DUL': 'Dulces y Chocolates',
  'SNK-GAL': 'Galletas y Cereales',
  'SNK-NUE': 'Nueces y Semillas',
  'SNK-PAP': 'Papas y Frituras',
};

interface SeedUserConfig {
  email: string;
  password: string;
  role: Role;
}

interface ProductSeedInput {
  sourceId: number | null;
  upcDescription: string;
  upcCode: string;
  subCategoryId: number;
  dateAdded: Date;
  updatedDate: Date;
  addedBy: string;
  modifiedBy: string;
}

const SEED_USERS: readonly SeedUserConfig[] = [
  {
    email: 'admin@prueba.local',
    password: 'Admin123!',
    role: Role.admin,
  },
  {
    email: 'manager@prueba.local',
    password: 'Manager123!',
    role: Role.manager,
  },
];

function resolveSeedDatabaseUrl(): string {
  const envUrl = process.env.DATABASE_URL?.trim();
  if (envUrl) {
    return envUrl;
  }

  if (process.env.NODE_ENV !== 'production') {
    return DEV_FALLBACK_DATABASE_URL;
  }

  throw new Error(
    'DATABASE_URL environment variable is required when NODE_ENV=production',
  );
}

async function seed(): Promise<void> {
  const databaseUrl = resolveSeedDatabaseUrl();
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

  try {
    const csvPath = path.resolve(__dirname, '../../../data/productos.csv');
    const csvContent = fs.readFileSync(csvPath, 'utf8');
    const parsed = parseProductsCsv(csvContent);

    const existingCategories = await prisma.category.findMany({
      select: { code: true },
    });
    const existingCategoryCodes = new Set(
      existingCategories.map((category) => category.code),
    );

    const categoryIdByCode = new Map<string, number>();
    let categoriesCreated = 0;

    for (const code of parsed.categories) {
      const name = CATEGORY_DISPLAY_NAMES[code] ?? code;
      const category = await prisma.category.upsert({
        where: { code },
        update: { name },
        create: { code, name },
      });
      categoryIdByCode.set(code, category.id);
      if (!existingCategoryCodes.has(code)) {
        categoriesCreated += 1;
      }
    }

    const existingSubCategories = await prisma.subCategory.findMany({
      select: { code: true },
    });
    const existingSubCategoryCodes = new Set(
      existingSubCategories.map((subCategory) => subCategory.code),
    );

    const subCategoryIdByCode = new Map<string, number>();
    let subCategoriesCreated = 0;

    for (const subCategoryData of parsed.subCategories) {
      const categoryId = categoryIdByCode.get(subCategoryData.categoryCode);
      if (categoryId === undefined) {
        throw new Error(
          `Missing parent category for subcategory ${subCategoryData.code}`,
        );
      }

      const name =
        SUBCATEGORY_DISPLAY_NAMES[subCategoryData.code] ?? subCategoryData.code;
      const subCategory = await prisma.subCategory.upsert({
        where: { code: subCategoryData.code },
        update: { name, categoryId },
        create: { code: subCategoryData.code, name, categoryId },
      });
      subCategoryIdByCode.set(subCategoryData.code, subCategory.id);
      if (!existingSubCategoryCodes.has(subCategoryData.code)) {
        subCategoriesCreated += 1;
      }
    }

    const existingProducts = await prisma.product.findMany({
      select: { upcCode: true },
    });
    const existingUpcCodes = new Set(
      existingProducts.map((product) => product.upcCode),
    );

    const productsToCreate: ProductSeedInput[] = [];
    let productsSkippedExisting = 0;

    for (const product of parsed.products) {
      if (existingUpcCodes.has(product.upcCode)) {
        productsSkippedExisting += 1;
        continue;
      }

      const subCategoryId = subCategoryIdByCode.get(product.subCategoryCode);
      if (subCategoryId === undefined) {
        throw new Error(
          `Missing subcategory ${product.subCategoryCode} for UPC ${product.upcCode}`,
        );
      }

      productsToCreate.push({
        sourceId: product.sourceId,
        upcDescription: product.upcDescription,
        upcCode: product.upcCode,
        subCategoryId,
        dateAdded: product.dateAdded,
        updatedDate: product.updatedDate,
        addedBy: product.addedBy,
        modifiedBy: product.modifiedBy,
      });
    }

    let productsCreated = 0;
    if (productsToCreate.length > 0) {
      const batchResult = await prisma.product.createMany({
        data: productsToCreate,
        skipDuplicates: true,
      });
      productsCreated = batchResult.count;
    }

    const existingUsers = await prisma.user.findMany({
      select: { email: true },
    });
    const existingUserEmails = new Set(existingUsers.map((user) => user.email));
    let usersCreated = 0;

    for (const seedUser of SEED_USERS) {
      const passwordHash = await hash(seedUser.password, BCRYPT_SALT_ROUNDS);
      await prisma.user.upsert({
        where: { email: seedUser.email },
        update: { passwordHash, role: seedUser.role },
        create: {
          email: seedUser.email,
          passwordHash,
          role: seedUser.role,
        },
      });
      if (!existingUserEmails.has(seedUser.email)) {
        usersCreated += 1;
      }
    }

    const [totalCategories, totalSubCategories, totalProducts, totalUsers] =
      await Promise.all([
        prisma.category.count(),
        prisma.subCategory.count(),
        prisma.product.count(),
        prisma.user.count(),
      ]);

    const summary = {
      csvTotalRows: parsed.summary.totalRows,
      csvValidRows: parsed.summary.validRows,
      csvRejectedRows: parsed.summary.rejectedRows,
      categories: { created: categoriesCreated, totalInDb: totalCategories },
      subCategories: {
        created: subCategoriesCreated,
        totalInDb: totalSubCategories,
      },
      products: {
        created: productsCreated,
        skippedExisting: productsSkippedExisting,
        totalInDb: totalProducts,
      },
      users: { created: usersCreated, totalInDb: totalUsers },
      rejected: parsed.rejected,
    };

    console.log('=== Database Seed Summary ===');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error('Database seed failed:', error);
  process.exit(1);
});
