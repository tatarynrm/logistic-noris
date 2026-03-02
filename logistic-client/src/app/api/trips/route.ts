import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { tripSchema } from '@/lib/validations/trip';
import { z } from 'zod';
import type { TenderWithRoutes, TenderRoute } from '@/types/prisma';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Не авторизовано' }, { status: 401 });
    }

    const tenders = await prisma.tender.findMany({
      where: { user_id: session.userId },
      include: {
        routes: {
          orderBy: { sequence: 'asc' }
        }
      },
      orderBy: { created_at: 'desc' },
    });

    // Конвертуємо в старий формат для сумісності з фронтендом
    const trips = tenders.map((tender: TenderWithRoutes) => {
      const loadPoints = tender.routes
        .filter((r: TenderRoute) => r.type === 'load')
        .map((r: TenderRoute) => ({
          name: r.name,
          lat: r.lat,
          lng: r.lng,
          displayName: r.display_name
        }));
      
      const unloadPoints = tender.routes
        .filter((r: TenderRoute) => r.type === 'unload')
        .map((r: TenderRoute) => ({
          name: r.name,
          lat: r.lat,
          lng: r.lng,
          displayName: r.display_name
        }));

      return {
        ...tender,
        load_points: loadPoints,
        unload_points: unloadPoints,
        routes: undefined
      };
    });

    return NextResponse.json({ trips });
  } catch (error) {
    console.error('Помилка завантаження рейсів:', error);
    return NextResponse.json({ error: 'Помилка завантаження рейсів' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Не авторизовано' }, { status: 401 });
    }

    const body = await request.json();
    
    // Валідація з Zod
    const validatedData = tripSchema.parse(body);
    
    const tender = await prisma.tender.create({
      data: {
        user_id: session.userId,
        load_date: new Date(validatedData.load_date),
        unload_date: validatedData.unload_date ? new Date(validatedData.unload_date) : null,
        driver_name: validatedData.driver_name,
        driver_phone: validatedData.driver_phone,
        vehicle_info: validatedData.vehicle_info,
        owner_name: validatedData.owner_name || null,
        owner_phone: validatedData.owner_phone || null,
        client_name: validatedData.client_name,
        client_phone: validatedData.client_phone || null,
        client_payment: typeof validatedData.client_payment === 'string' 
          ? parseFloat(validatedData.client_payment) 
          : validatedData.client_payment,
        my_margin: typeof validatedData.my_margin === 'string'
          ? parseFloat(validatedData.my_margin)
          : validatedData.my_margin,
        margin_payer: validatedData.margin_payer,
        status: validatedData.status,
        routes: {
          create: [
            // Load points
            ...validatedData.load_points.map((point, index) => ({
              type: 'load',
              sequence: index,
              name: point.name,
              lat: point.lat,
              lng: point.lng,
              display_name: point.displayName,
            })),
            // Unload points
            ...validatedData.unload_points.map((point, index) => ({
              type: 'unload',
              sequence: index,
              name: point.name,
              lat: point.lat,
              lng: point.lng,
              display_name: point.displayName,
            })),
          ]
        }
      },
      include: {
        routes: {
          orderBy: { sequence: 'asc' }
        }
      }
    });

    // Конвертуємо в старий формат
    const trip = {
      ...tender,
      load_points: tender.routes
        .filter((r: TenderRoute) => r.type === 'load')
        .map((r: TenderRoute) => ({
          name: r.name,
          lat: r.lat,
          lng: r.lng,
          displayName: r.display_name
        })),
      unload_points: tender.routes
        .filter((r: TenderRoute) => r.type === 'unload')
        .map((r: TenderRoute) => ({
          name: r.name,
          lat: r.lat,
          lng: r.lng,
          displayName: r.display_name
        })),
      routes: undefined
    };

    const io = (global as any).io;
    if (io) {
      io.to(`user-${session.userId}`).emit('trip-created', trip);
    }

    return NextResponse.json({ trip });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { 
          error: error.errors[0].message,
          field: error.errors[0].path[0],
          errors: error.errors
        },
        { status: 400 }
      );
    }
    
    console.error('Помилка створення рейсу:', error);
    return NextResponse.json({ error: 'Помилка створення рейсу' }, { status: 500 });
  }
}
