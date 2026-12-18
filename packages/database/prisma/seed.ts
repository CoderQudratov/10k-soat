import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { scryptSync, randomBytes } from 'node:crypto';
import { AchievementCategory, createPrismaClient } from '../src/index.js';

const rootEnv = resolve(import.meta.dirname, '../../../.env');
if (existsSync(rootEnv)) {
  loadEnv({ path: rootEnv });
}

const prisma = createPrismaClient(process.env.DIRECT_URL ?? process.env.DATABASE_URL);

function hashSeedPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt:16384:8:1:${salt}:${derived}`;
}

async function seedCatalog() {
  const categories = [
    {
      slug: 'software-engineering',
      name: 'Software Engineering',
      description: 'Programming languages, systems architecture, algorithms, and DevOps.',
      displayOrder: 1,
      subcategories: [
        { slug: 'backend-systems', name: 'Backend & Systems' },
        { slug: 'frontend-mobile', name: 'Frontend & Mobile' },
        { slug: 'ai-ml', name: 'AI & Machine Learning' },
      ],
      skills: [
        {
          slug: 'typescript-engineering',
          name: 'TypeScript Engineering',
          sub: 'backend-systems',
          desc: 'Building type-safe full-stack systems and APIs with TypeScript.',
        },
        {
          slug: 'rust-systems',
          name: 'Rust Systems Programming',
          sub: 'backend-systems',
          desc: 'Memory-safe systems, concurrency, and high-throughput services.',
        },
        {
          slug: 'distributed-systems',
          name: 'Distributed Systems Architecture',
          sub: 'backend-systems',
          desc: 'Consensus, fault tolerance, replication, and scalable backend design.',
        },
        {
          slug: 'machine-learning',
          name: 'Machine Learning & Deep Learning',
          sub: 'ai-ml',
          desc: 'Model training, evaluation, transformers, and applied ML engineering.',
        },
      ],
    },
    {
      slug: 'languages',
      name: 'Languages',
      description: 'Spoken and written world languages.',
      displayOrder: 2,
      subcategories: [
        { slug: 'european', name: 'European Languages' },
        { slug: 'asian', name: 'Asian Languages' },
      ],
      skills: [
        {
          slug: 'english-fluency',
          name: 'English Mastery',
          sub: 'european',
          desc: 'Speaking, writing, listening, and academic/professional fluency.',
        },
        {
          slug: 'japanese-fluency',
          name: 'Japanese Language',
          sub: 'asian',
          desc: 'Kanji, grammar, listening comprehension, and conversation.',
        },
        {
          slug: 'arabic-fluency',
          name: 'Arabic Language',
          sub: 'asian',
          desc: 'Modern Standard Arabic reading, morphology, and spoken fluency.',
        },
      ],
    },
    {
      slug: 'music',
      name: 'Music',
      description: 'Instrumental performance, composition, and ear training.',
      displayOrder: 3,
      subcategories: [
        { slug: 'instruments', name: 'Instruments' },
        { slug: 'production', name: 'Composition & Production' },
      ],
      skills: [
        {
          slug: 'piano-performance',
          name: 'Piano Performance',
          sub: 'instruments',
          desc: 'Technique, sight-reading, repertoire, and improvisation.',
        },
        {
          slug: 'guitar-mastery',
          name: 'Guitar',
          sub: 'instruments',
          desc: 'Fingerstyle, harmony, scales, and rhythmic precision.',
        },
        {
          slug: 'music-production',
          name: 'Music Production & Mixing',
          sub: 'production',
          desc: 'Arrangement, sound design, mixing, and mastering.',
        },
      ],
    },
    {
      slug: 'design-art',
      name: 'Design & Visual Arts',
      description: 'Product design, illustration, typography, and motion.',
      displayOrder: 4,
      subcategories: [
        { slug: 'product-design', name: 'UI/UX & Product Design' },
        { slug: 'fine-arts', name: 'Drawing & Illustration' },
      ],
      skills: [
        {
          slug: 'ui-ux-design',
          name: 'Product & UI/UX Design',
          sub: 'product-design',
          desc: 'Information architecture, typography, interaction design, and systems.',
        },
        {
          slug: 'digital-illustration',
          name: 'Drawing & Digital Illustration',
          sub: 'fine-arts',
          desc: 'Anatomy, perspective, lighting, and visual storytelling.',
        },
      ],
    },
    {
      slug: 'science-math',
      name: 'Mathematics & Science',
      description: 'Pure and applied mathematics, physics, and quantitative reasoning.',
      displayOrder: 5,
      subcategories: [
        { slug: 'mathematics', name: 'Mathematics' },
        { slug: 'physics', name: 'Physics' },
      ],
      skills: [
        {
          slug: 'applied-mathematics',
          name: 'Applied Mathematics & Linear Algebra',
          sub: 'mathematics',
          desc: 'Calculus, linear algebra, probability, and proof writing.',
        },
        {
          slug: 'theoretical-physics',
          name: 'Physics',
          sub: 'physics',
          desc: 'Classical mechanics, electromagnetism, and quantum foundations.',
        },
      ],
    },
    {
      slug: 'sports-craft',
      name: 'Athletics & Physical Craft',
      description: 'Endurance, martial arts, chess, and deliberate physical training.',
      displayOrder: 6,
      subcategories: [
        { slug: 'mind-sports', name: 'Strategy & Mind Sports' },
        { slug: 'athletics', name: 'Physical Training' },
      ],
      skills: [
        {
          slug: 'chess-mastery',
          name: 'Chess',
          sub: 'mind-sports',
          desc: 'Tactics, endgame study, opening theory, and classical game analysis.',
        },
        {
          slug: 'endurance-running',
          name: 'Endurance Running',
          sub: 'athletics',
          desc: 'Aerobic base building, threshold pacing, and marathon preparation.',
        },
      ],
    },
  ];

  for (const cat of categories) {
    const savedCategory = await prisma.skillCategory.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        description: cat.description,
        displayOrder: cat.displayOrder,
      },
      create: {
        slug: cat.slug,
        name: cat.name,
        description: cat.description,
        displayOrder: cat.displayOrder,
      },
    });

    const subMap = new Map<string, string>();
    for (const sub of cat.subcategories) {
      const savedSub = await prisma.skillSubcategory.upsert({
        where: {
          categoryId_slug: { categoryId: savedCategory.id, slug: sub.slug },
        },
        update: { name: sub.name },
        create: {
          categoryId: savedCategory.id,
          slug: sub.slug,
          name: sub.name,
        },
      });
      subMap.set(sub.slug, savedSub.id);
    }

    for (const sk of cat.skills) {
      await prisma.skill.upsert({
        where: { slug: sk.slug },
        update: {
          name: sk.name,
          description: sk.desc,
          categoryId: savedCategory.id,
          subcategoryId: subMap.get(sk.sub) ?? null,
          isSystem: true,
        },
        create: {
          slug: sk.slug,
          name: sk.name,
          description: sk.desc,
          categoryId: savedCategory.id,
          subcategoryId: subMap.get(sk.sub) ?? null,
          isSystem: true,
        },
      });
    }
  }
}

async function seedAchievements() {
  const achievements: Array<{
    code: string;
    name: string;
    description: string;
    category: AchievementCategory;
    thresholdValue: number;
    badgeIcon: string;
  }> = [
    {
      code: 'SESSION_1',
      name: 'First Step',
      description: 'Complete your very first focused practice session.',
      category: AchievementCategory.SESSIONS,
      thresholdValue: 1,
      badgeIcon: 'sparkles',
    },
    {
      code: 'SESSION_10',
      name: 'Building Rhythm',
      description: 'Complete 10 focused practice sessions.',
      category: AchievementCategory.SESSIONS,
      thresholdValue: 10,
      badgeIcon: 'repeat',
    },
    {
      code: 'SESSION_100',
      name: 'Session Centurion',
      description: 'Complete 100 focused practice sessions.',
      category: AchievementCategory.SESSIONS,
      thresholdValue: 100,
      badgeIcon: 'award',
    },
    {
      code: 'HOURS_1',
      name: 'First Hour',
      description: 'Log 1 hour of focused deliberate practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 1,
      badgeIcon: 'clock',
    },
    {
      code: 'HOURS_10',
      name: 'Ten Hours Strong',
      description: 'Reach 10 total hours of focused practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 10,
      badgeIcon: 'flame',
    },
    {
      code: 'HOURS_100',
      name: 'Hundred Hour Club',
      description: 'Accumulate 100 hours of focused practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 100,
      badgeIcon: 'shield',
    },
    {
      code: 'HOURS_500',
      name: 'Deep Practitioner',
      description: 'Accumulate 500 hours of focused practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 500,
      badgeIcon: 'compass',
    },
    {
      code: 'HOURS_1000',
      name: 'One Thousand Hours',
      description: 'Cross 1,000 cumulative hours of focused practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 1000,
      badgeIcon: 'trophy',
    },
    {
      code: 'HOURS_5000',
      name: 'Halfway to Ten Thousand',
      description: 'Accumulate 5,000 hours of deliberate practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 5000,
      badgeIcon: 'crown',
    },
    {
      code: 'HOURS_10000',
      name: '10K Soat Master',
      description: 'Reach 10,000 total hours of recorded deliberate practice.',
      category: AchievementCategory.HOURS,
      thresholdValue: 10000,
      badgeIcon: 'star',
    },
    {
      code: 'STREAK_3',
      name: 'Three-Day Spark',
      description: 'Practice for 3 consecutive days.',
      category: AchievementCategory.STREAK,
      thresholdValue: 3,
      badgeIcon: 'zap',
    },
    {
      code: 'STREAK_7',
      name: 'Weekly Consistency',
      description: 'Maintain a 7-day practice streak.',
      category: AchievementCategory.STREAK,
      thresholdValue: 7,
      badgeIcon: 'calendar',
    },
    {
      code: 'STREAK_30',
      name: 'Monthly Habit',
      description: 'Maintain a 30-day consecutive practice streak.',
      category: AchievementCategory.STREAK,
      thresholdValue: 30,
      badgeIcon: 'medal',
    },
    {
      code: 'JOURNAL_1',
      name: 'Reflective Mind',
      description: 'Write your first practice journal entry.',
      category: AchievementCategory.JOURNAL,
      thresholdValue: 1,
      badgeIcon: 'book',
    },
    {
      code: 'SKILLS_3',
      name: 'Polymath',
      description: 'Track at least 3 active skills simultaneously.',
      category: AchievementCategory.SKILLS,
      thresholdValue: 3,
      badgeIcon: 'layers',
    },
  ];

  for (const item of achievements) {
    await prisma.achievement.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        description: item.description,
        category: item.category,
        thresholdValue: item.thresholdValue,
        badgeIcon: item.badgeIcon,
      },
      create: item,
    });
  }
}

async function seedOptionalDemoUser() {
  if (process.env.SEED_DEMO_USER !== 'true') {
    return;
  }

  const demoEmail = 'demo@10ksoat.local';
  const existing = await prisma.user.findUnique({ where: { email: demoEmail } });
  if (existing) return;

  const user = await prisma.user.create({
    data: {
      email: demoEmail,
      passwordHash: hashSeedPassword('DemoPass123!'),
      emailVerifiedAt: new Date(),
      profile: {
        create: {
          displayName: 'Demo Practitioner',
          username: 'demo_practitioner',
          timezone: 'UTC',
        },
      },
      settings: {
        create: {},
      },
      authAccounts: {
        create: {
          provider: 'EMAIL',
          providerAccountId: demoEmail,
        },
      },
    },
  });

  const tsSkill = await prisma.skill.findUnique({ where: { slug: 'typescript-engineering' } });
  if (tsSkill) {
    await prisma.userSkill.create({
      data: {
        userId: user.id,
        skillId: tsSkill.id,
        targetHours: 10000,
      },
    });
  }
}

async function main() {
  await seedCatalog();
  await seedAchievements();
  await seedOptionalDemoUser();
  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
