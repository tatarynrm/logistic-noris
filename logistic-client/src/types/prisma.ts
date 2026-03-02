import { prisma } from '@/lib/db';

export type TenderRoute = NonNullable<Awaited<ReturnType<typeof prisma.tender_route.findFirst>>>;

export type TenderWithRoutes = NonNullable<Awaited<ReturnType<typeof prisma.tender.findFirst>>> & {
  routes: TenderRoute[];
};
