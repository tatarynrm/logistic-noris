import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import type { TenderRoute } from '@/types/prisma';

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Не авторизовано' }, { status: 401 });
    }

    const data = await request.json();
    const { id } = params;

    const existingTender = await prisma.tender.findUnique({ where: { id } });
    if (!existingTender || existingTender.user_id !== session.userId) {
      return NextResponse.json({ error: 'Рейс не знайдено' }, { status: 404 });
    }

    const tender = await prisma.tender.update({
      where: { id },
      data: {
        load_date: new Date(data.load_date),
        unload_date: data.unload_date ? new Date(data.unload_date) : null,
        driver_name: data.driver_name,
        driver_phone: data.driver_phone,
        vehicle_info: data.vehicle_info,
        owner_name: data.owner_name || null,
        owner_phone: data.owner_phone || null,
        client_name: data.client_name,
        client_phone: data.client_phone || null,
        client_payment: parseFloat(data.client_payment),
        my_margin: parseFloat(data.my_margin),
        margin_payer: data.margin_payer,
        status: data.status,
        routes: {
          deleteMany: {},
          create: [
            ...data.load_points.map((point: any, index: number) => ({
              type: 'load',
              sequence: index,
              name: point.name,
              lat: point.lat,
              lng: point.lng,
              display_name: point.displayName,
            })),
            ...data.unload_points.map((point: any, index: number) => ({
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
      io.to(`user-${session.userId}`).emit('trip-updated', trip);
    }

    return NextResponse.json({ trip });
  } catch (error) {
    console.error('Помилка оновлення рейсу:', error);
    return NextResponse.json({ error: 'Помилка оновлення рейсу' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Не авторизовано' }, { status: 401 });
    }

    const { id } = params;

    const existingTender = await prisma.tender.findUnique({ where: { id } });
    if (!existingTender || existingTender.user_id !== session.userId) {
      return NextResponse.json({ error: 'Рейс не знайдено' }, { status: 404 });
    }

    await prisma.tender.delete({ where: { id } });
    
    const io = (global as any).io;
    if (io) {
      io.to(`user-${session.userId}`).emit('trip-deleted', { id });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Помилка видалення рейсу:', error);
    return NextResponse.json({ error: 'Помилка видалення рейсу' }, { status: 500 });
  }
}
