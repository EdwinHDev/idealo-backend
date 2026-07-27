/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In, Between, MoreThanOrEqual } from 'typeorm';
import { Order } from '../order/entities/order.entity';
import { OrderPayment } from '../order/entities/order-payment.entity';
import { InventoryBatchItem } from '../inventory/entities/inventory-batch-item.entity';
import { User } from '../user/entities/user.entity';
import { Category } from '../category/entities/category.entity';
import { ActivityLog } from '../activity-log/entities/activity-log.entity';
import { InventoryService } from '../inventory/inventory.service';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,

    @InjectRepository(InventoryBatchItem)
    private readonly batchItemRepository: Repository<InventoryBatchItem>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,

    @InjectRepository(ActivityLog)
    private readonly activityLogRepository: Repository<ActivityLog>,

    private readonly inventoryService: InventoryService,
  ) {}

  async getStats(
    range: '1d' | '7d' | '15d' | '30d' | '12m' | 'custom',
    startDateStr?: string,
    endDateStr?: string,
  ) {
    let now = new Date();
    let currentStart = new Date();
    let prevStart = new Date();
    let prevEnd = new Date();

    if (range === 'custom' && startDateStr && endDateStr) {
      currentStart = new Date(startDateStr);
      currentStart.setHours(0, 0, 0, 0);

      now = new Date(endDateStr);
      now.setHours(23, 59, 59, 999);

      const durationMs = now.getTime() - currentStart.getTime();
      prevStart = new Date(currentStart.getTime() - durationMs);
      prevEnd = new Date(currentStart.getTime());
    } else if (range === '1d') {
      currentStart = new Date();
      currentStart.setHours(0, 0, 0, 0);

      prevStart = new Date(currentStart);
      prevStart.setDate(prevStart.getDate() - 1);

      prevEnd = new Date(now);
      prevEnd.setDate(prevEnd.getDate() - 1);
    } else if (range === '7d') {
      currentStart.setDate(now.getDate() - 7);
      prevStart.setDate(now.getDate() - 14);
      prevEnd.setDate(now.getDate() - 7);
    } else if (range === '15d') {
      currentStart.setDate(now.getDate() - 15);
      prevStart.setDate(now.getDate() - 30);
      prevEnd.setDate(now.getDate() - 15);
    } else if (range === '12m') {
      currentStart.setFullYear(now.getFullYear() - 1);
      prevStart.setFullYear(now.getFullYear() - 2);
      prevEnd.setFullYear(now.getFullYear() - 1);
    } else {
      // Default: '30d'
      currentStart.setDate(now.getDate() - 30);
      prevStart.setDate(now.getDate() - 60);
      prevEnd.setDate(now.getDate() - 30);
    }

    // ─── 1. SALES KPI ───
    const currentSalesRaw = await this.orderRepository
      .createQueryBuilder('o')
      .select(
        "SUM(CASE WHEN o.status = 'completado' THEN o.total ELSE o.advancePayment END)",
        'total',
      )
      .where('o.status IN (:...statuses)', {
        statuses: ['completado', 'pendiente'],
      })
      .andWhere('o.createdAt >= :start', { start: currentStart })
      .andWhere('o.createdAt <= :end', { end: now })
      .getRawOne();

    const prevSalesRaw = await this.orderRepository
      .createQueryBuilder('o')
      .select(
        "SUM(CASE WHEN o.status = 'completado' THEN o.total ELSE o.advancePayment END)",
        'total',
      )
      .where('o.status IN (:...statuses)', {
        statuses: ['completado', 'pendiente'],
      })
      .andWhere('o.createdAt >= :start', { start: prevStart })
      .andWhere('o.createdAt < :end', { end: prevEnd })
      .getRawOne();

    const currentSales = Number(currentSalesRaw?.total || 0);
    const prevSales = Number(prevSalesRaw?.total || 0);

    let salesChange = '+0.0%';
    let salesUp = true;
    if (prevSales > 0) {
      const change = ((currentSales - prevSales) / prevSales) * 100;
      salesChange = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
      salesUp = change >= 0;
    } else if (currentSales > 0) {
      salesChange = '+100.0%';
      salesUp = true;
    }

    // ─── 2. ORDERS KPI ───
    const currentOrdersCount = await this.orderRepository.count({
      where: {
        status: In(['completado', 'pendiente']),
        createdAt: this.betweenDates(currentStart, now),
      },
    });

    const prevOrdersCount = await this.orderRepository.count({
      where: {
        status: In(['completado', 'pendiente']),
        createdAt: this.betweenDates(prevStart, prevEnd),
      },
    });

    let ordersChange = '+0.0%';
    let ordersUp = true;
    if (prevOrdersCount > 0) {
      const change =
        ((currentOrdersCount - prevOrdersCount) / prevOrdersCount) * 100;
      ordersChange = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`;
      ordersUp = change >= 0;
    } else if (currentOrdersCount > 0) {
      ordersChange = '+100.0%';
      ordersUp = true;
    }

    // ─── 3. INVENTORY ITEMS KPI ───
    // Total unique products with positive stock in published batches
    const uniqueProductsCountRaw = await this.batchItemRepository
      .createQueryBuilder('item')
      .innerJoin('item.batch', 'batch')
      .select('COUNT(DISTINCT item.articleId)', 'count')
      .where('batch.status = :status', { status: 'PUBLISHED' })
      .andWhere('item.remainingQuantity > 0')
      .getRawOne();

    const uniqueProductsCount = Number(uniqueProductsCountRaw?.count || 0);

    // Low stock count evaluating raw material units of measure & minQuantity thresholds
    let lowStockCount = 0;
    try {
      const consolidatedStocks = await this.inventoryService.getConsolidatedStocks();
      const stocksList = Array.isArray(consolidatedStocks)
        ? consolidatedStocks
        : (consolidatedStocks as any).data || [];
      const criticalArticleIds = new Set<string>();
      for (const item of stocksList) {
        if (item.warning === true) {
          criticalArticleIds.add(item.articleId || item.id);
        }
      }
      lowStockCount = criticalArticleIds.size;
    } catch {
      const lowStockCountRaw = await this.batchItemRepository
        .createQueryBuilder('item')
        .innerJoin('item.batch', 'batch')
        .select('COUNT(DISTINCT item.articleId)', 'count')
        .where('batch.status = :status', { status: 'PUBLISHED' })
        .andWhere('item.remainingQuantity > 0')
        .andWhere('item.remainingQuantity <= 5')
        .getRawOne();
      lowStockCount = Number(lowStockCountRaw?.count || 0);
    }

    // ─── 4. ACTIVE COLLABORATORS KPI ───
    const totalUsers = await this.userRepository.count();
    const newUsers = await this.userRepository.count({
      where: {
        createdAt: this.betweenDates(currentStart, now),
      },
    });

    // ─── 4.5. RECEIVABLES & INVENTORY VALUE KPIs ───
    const receivablesRaw = await this.orderRepository
      .createQueryBuilder('o')
      .select('SUM(o.total - o.advancePayment)', 'receivables')
      .where('o.paymentStatus = :paymentStatus', { paymentStatus: 'debt' })
      .andWhere('o.status != :cancelStatus', { cancelStatus: 'cancelado' })
      .getRawOne();

    const receivables = Number(receivablesRaw?.receivables || 0);

    const inventoryValueRaw = await this.batchItemRepository
      .createQueryBuilder('item')
      .innerJoin('item.batch', 'batch')
      .select('SUM(item.costPrice * item.remainingQuantity)', 'totalValue')
      .where('batch.status = :status', { status: 'PUBLISHED' })
      .andWhere('item.remainingQuantity > 0')
      .getRawOne();

    const inventoryValue = Number(inventoryValueRaw?.totalValue || 0);

    // ─── 4.6. RECENT SYSTEM ACTIVITIES ───
    const rawActivities = await this.activityLogRepository.find({
      order: { createdAt: 'DESC' },
      take: 5,
      relations: { user: true },
      select: {
        id: true,
        action: true,
        module: true,
        createdAt: true,
        user: {
          id: true,
          firstName: true,
          lastName: true,
        },
      },
    });

    const recentActivities = rawActivities.map((act) => {
      let actionLabel = 'realizó una acción';
      if (act.action === 'CREATE') actionLabel = 'creó';
      else if (act.action === 'UPDATE') actionLabel = 'actualizó';
      else if (act.action === 'DELETE') actionLabel = 'eliminó';

      let moduleLabel = act.module;
      if (act.module === 'inventory') moduleLabel = 'el inventario';
      else if (act.module === 'orders') moduleLabel = 'un pedido';
      else if (act.module === 'articles') moduleLabel = 'un artículo';
      else if (act.module === 'customers') moduleLabel = 'un cliente';
      else if (act.module === 'category') moduleLabel = 'una categoría';
      else if (act.module === 'raw-materials') moduleLabel = 'materia prima';
      else if (act.module === 'users') moduleLabel = 'un colaborador';
      else if (act.module === 'roles') moduleLabel = 'roles';
      else if (act.module === 'auth') moduleLabel = 'la sesión';

      const userName = act.user
        ? `${act.user.firstName} ${act.user.lastName}`
        : 'Sistema';

      const diffMs = new Date().getTime() - act.createdAt.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

      let timeLabel = 'Hace un momento';
      if (diffMins >= 1 && diffMins < 60) {
        timeLabel = `Hace ${diffMins} min`;
      } else if (diffHours >= 1 && diffHours < 24) {
        timeLabel = `Hace ${diffHours} h`;
      } else if (diffHours >= 24) {
        timeLabel = act.createdAt.toLocaleDateString('es-ES', {
          day: '2-digit',
          month: 'short',
        });
      }

      return {
        id: act.id,
        user: userName,
        action: act.action,
        module: act.module,
        description: `${userName} ${actionLabel} ${moduleLabel}`,
        time: timeLabel,
      };
    });

    // ─── 5. CHART DATA (SERIES) ───
    const chartData = await this.generateChartData(range, currentStart, now);

    // ─── 6. CATEGORIES DISTRIBUTION ───
    const categoriesShare = await this.generateCategoryDistribution(
      currentStart,
      now,
    );

    // ─── 7. RECENT ORDERS ───
    const recentOrders = await this.getRecentOrders();

    return {
      sales: this.formatCurrency(currentSales),
      salesChange,
      salesUp,
      orders: String(currentOrdersCount),
      ordersChange,
      ordersUp,
      items: uniqueProductsCount.toLocaleString('es-ES'),
      itemsAlert: `${lowStockCount} con bajo stock`,
      users: String(totalUsers),
      usersChange: `+${newUsers} creados`,
      receivables: this.formatCurrency(receivables),
      inventoryValue: this.formatCurrency(inventoryValue),
      recentActivities,
      chartData,
      categories: categoriesShare,
      recentOrders,
      financialBreakdown: await this.getFinancialBreakdown(currentStart, now),
      debtors: await this.getDebtors(),
    };
  }

  private async getFinancialBreakdown(start: Date, end: Date) {
    const paymentMethodsList = [
      'efectivo',
      'divisa',
      'pago_movil',
      'transferencia',
      'otros',
    ];

    const periodPayments = await this.orderRepository.manager
      .createQueryBuilder(OrderPayment, 'op')
      .innerJoin('op.order', 'order')
      .where('op.createdAt >= :start', { start })
      .andWhere('op.createdAt <= :end', { end })
      .andWhere('order.status IN (:...statuses)', {
        statuses: ['completado', 'pendiente'],
      })
      .getMany();

    const totalRevenue = periodPayments.reduce(
      (sum, p) => sum + Number(p.amount),
      0,
    );

    const breakdown: Record<string, any> = {};
    for (const method of paymentMethodsList) {
      breakdown[method] = {
        raw: 0,
        amount: this.formatCurrency(0),
        percentage: 0,
      };
    }

    for (const payment of periodPayments) {
      const method = payment.method;
      const amount = Number(payment.amount);
      if (breakdown[method]) {
        breakdown[method].raw += amount;
      } else {
        breakdown['otros'].raw += amount;
      }
    }

    for (const method of paymentMethodsList) {
      const raw = breakdown[method].raw;
      breakdown[method].raw = Math.round(raw * 100) / 100;
      breakdown[method].amount = this.formatCurrency(raw);
      breakdown[method].percentage =
        totalRevenue > 0 ? Math.round((raw / totalRevenue) * 100) : 0;
    }

    return {
      rawTotal: Math.round(totalRevenue * 100) / 100,
      total: this.formatCurrency(totalRevenue),
      breakdown,
    };
  }

  private betweenDates(start: Date, end: Date) {
    return Between(start, end);
  }

  private formatCurrency(val: number) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(val);
  }

  private async generateChartData(
    range: '1d' | '7d' | '15d' | '30d' | '12m' | 'custom',
    start: Date,
    end: Date,
  ) {
    const orders = await this.orderRepository
      .createQueryBuilder('o')
      .where('o.createdAt >= :start', { start })
      .andWhere('o.createdAt <= :end', { end })
      .andWhere('o.status IN (:...statuses)', {
        statuses: ['completado', 'pendiente'],
      })
      .orderBy('o.createdAt', 'ASC')
      .getMany();

    if (range === '1d') {
      const points: any[] = [];
      const hours = [8, 10, 12, 14, 16, 18, 20, 22];
      for (let i = 0; i < hours.length; i++) {
        const hour = hours[i];
        const hourStart = new Date(start);
        hourStart.setHours(i === 0 ? 0 : hours[i - 1], 0, 0, 0);

        const hourEnd = new Date(start);
        hourEnd.setHours(hour, 59, 59, 999);

        const bucketOrders = orders.filter(
          (o) => o.createdAt >= hourStart && o.createdAt <= hourEnd,
        );
        const bucketSales = bucketOrders.reduce(
          (sum, o) =>
            sum +
            (o.status === 'completado'
              ? Number(o.total)
              : Number(o.advancePayment)),
          0,
        );

        points.push({
          label: `${String(hour).padStart(2, '0')}:00`,
          value: Math.round(bucketSales * 100) / 100,
          orders: bucketOrders.length,
        });
      }
      return points;
    }

    if (range === '15d') {
      const points: any[] = [];
      for (let i = 14; i >= 0; i--) {
        const date = new Date();
        date.setDate(end.getDate() - i);

        const dayStart = new Date(date);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(date);
        dayEnd.setHours(23, 59, 59, 999);

        const dayOrders = orders.filter(
          (o) => o.createdAt >= dayStart && o.createdAt <= dayEnd,
        );
        const daySales = dayOrders.reduce(
          (sum, o) =>
            sum +
            (o.status === 'completado'
              ? Number(o.total)
              : Number(o.advancePayment)),
          0,
        );

        points.push({
          label: `${date.getDate()} ${date.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}`,
          value: Math.round(daySales * 100) / 100,
          orders: dayOrders.length,
        });
      }
      return points;
    }

    if (range === 'custom') {
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

      if (diffDays <= 12) {
        const daysOfWeek = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
        const points: any[] = [];
        for (let i = 0; i < diffDays; i++) {
          const date = new Date(start);
          date.setDate(start.getDate() + i);

          const dayStart = new Date(date);
          dayStart.setHours(0, 0, 0, 0);
          const dayEnd = new Date(date);
          dayEnd.setHours(23, 59, 59, 999);

          const dayOrders = orders.filter(
            (o) => o.createdAt >= dayStart && o.createdAt <= dayEnd,
          );
          const daySales = dayOrders.reduce(
            (sum, o) =>
              sum +
              (o.status === 'completado'
                ? Number(o.total)
                : Number(o.advancePayment)),
            0,
          );

          const label = diffDays === 7
            ? daysOfWeek[date.getDay()]
            : `${date.getDate()} ${date.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}`;

          points.push({
            label,
            value: Math.round(daySales * 100) / 100,
            orders: dayOrders.length,
          });
        }
        return points;
      } else if (diffDays > 12 && diffDays <= 90) {
        const points: any[] = [];
        const numChunks = 5;
        const step = diffDays / numChunks;
        for (let w = 1; w <= numChunks; w++) {
          const wStart = new Date(start);
          wStart.setDate(start.getDate() + (w - 1) * step);
          const wEnd = new Date(start);
          wEnd.setDate(start.getDate() + w * step);

          const chunkOrders = orders.filter(
            (o) => o.createdAt >= wStart && o.createdAt < wEnd,
          );
          const chunkSales = chunkOrders.reduce(
            (sum, o) =>
              sum +
              (o.status === 'completado'
                ? Number(o.total)
                : Number(o.advancePayment)),
            0,
          );

          points.push({
            label: `P${w}`,
            value: Math.round(chunkSales * 100) / 100,
            orders: chunkOrders.length,
          });
        }
        return points;
      } else {
        const points: any[] = [];
        const startYear = start.getFullYear();
        const startMonth = start.getMonth();
        const endYear = end.getFullYear();
        const endMonth = end.getMonth();

        const totalMonths = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
        const months = [
          'Ene',
          'Feb',
          'Mar',
          'Abr',
          'May',
          'Jun',
          'Jul',
          'Ago',
          'Sep',
          'Oct',
          'Nov',
          'Dic',
        ];

        for (let i = 0; i < totalMonths; i++) {
          const date = new Date(startYear, startMonth + i, 1);
          const mIdx = date.getMonth();
          const year = date.getFullYear();

          const monthOrders = orders.filter(
            (o) =>
              o.createdAt.getMonth() === mIdx &&
              o.createdAt.getFullYear() === year,
          );
          const monthSales = monthOrders.reduce(
            (sum, o) =>
              sum +
              (o.status === 'completado'
                ? Number(o.total)
                : Number(o.advancePayment)),
            0,
          );

          points.push({
            label: `${months[mIdx]} ${String(year).substring(2)}`,
            value: Math.round(monthSales * 100) / 100,
            orders: monthOrders.length,
          });
        }
        return points;
      }
    }

    if (range === '7d') {
      const daysOfWeek = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
      const points: any[] = [];
      for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(end.getDate() - i);
        const dayLabel = daysOfWeek[date.getDay()];
        const dayStart = new Date(date);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(date);
        dayEnd.setHours(23, 59, 59, 999);

        const dayOrders = orders.filter(
          (o) => o.createdAt >= dayStart && o.createdAt <= dayEnd,
        );
        const daySales = dayOrders.reduce(
          (sum, o) =>
            sum +
            (o.status === 'completado'
              ? Number(o.total)
              : Number(o.advancePayment)),
          0,
        );

        points.push({
          label: dayLabel,
          value: Math.round(daySales * 100) / 100,
          orders: dayOrders.length,
        });
      }
      return points;
    }

    if (range === '12m') {
      const months = [
        'Ene',
        'Feb',
        'Mar',
        'Abr',
        'May',
        'Jun',
        'Jul',
        'Ago',
        'Sep',
        'Oct',
        'Nov',
        'Dic',
      ];
      const points: any[] = [];
      for (let i = 11; i >= 0; i--) {
        const date = new Date();
        date.setMonth(end.getMonth() - i);
        const mIdx = date.getMonth();
        const year = date.getFullYear();

        const monthOrders = orders.filter(
          (o) =>
            o.createdAt.getMonth() === mIdx &&
            o.createdAt.getFullYear() === year,
        );
        const monthSales = monthOrders.reduce(
          (sum, o) =>
            sum +
            (o.status === 'completado'
              ? Number(o.total)
              : Number(o.advancePayment)),
          0,
        );

        points.push({
          label: months[mIdx],
          value: Math.round(monthSales * 100) / 100,
          orders: monthOrders.length,
        });
      }
      return points;
    }

    // Default: '30d' -> Split into 4 weekly chunks
    const points: any[] = [];
    const step = 30 / 4; // 7.5 days per chunk
    for (let w = 1; w <= 4; w++) {
      const wStart = new Date(start);
      wStart.setDate(start.getDate() + (w - 1) * step);
      const wEnd = new Date(start);
      wEnd.setDate(start.getDate() + w * step);

      const weekOrders = orders.filter(
        (o) => o.createdAt >= wStart && o.createdAt < wEnd,
      );
      const weekSales = weekOrders.reduce(
        (sum, o) =>
          sum +
          (o.status === 'completado'
            ? Number(o.total)
            : Number(o.advancePayment)),
        0,
      );

      points.push({
        label: `Semana ${w}`,
        value: Math.round(weekSales * 100) / 100,
        orders: weekOrders.length,
      });
    }
    return points;
  }

  private async generateCategoryDistribution(start: Date, end: Date) {
    const rawCategories = await this.orderRepository
      .createQueryBuilder('o')
      .innerJoin('o.items', 'oi')
      .innerJoin('oi.article', 'a')
      .leftJoin('a.category', 'c')     // LEFT JOIN: includes articles without a category (RAW_MATERIAL)
      .select("COALESCE(c.name, 'Ventas Directas')", 'name')
      .addSelect('SUM(oi.subtotal)', 'subtotal')
      .where('o.status = :status', { status: 'completado' })
      .andWhere('o.createdAt >= :start', { start })
      .andWhere('o.createdAt <= :end', { end })
      .groupBy("COALESCE(c.name, 'Ventas Directas')")
      .orderBy('SUM(oi.subtotal)', 'DESC')
      .getRawMany();

    const totalRevenue = rawCategories.reduce(
      (sum, r) => sum + Number(r.subtotal),
      0,
    );

    const colorPalettes = [
      { color: 'text-blue-500', bg: 'bg-blue-500', stroke: '#3b82f6' },
      { color: 'text-emerald-500', bg: 'bg-emerald-500', stroke: '#10b981' },
      { color: 'text-amber-500', bg: 'bg-amber-500', stroke: '#f59e0b' },
      { color: 'text-purple-500', bg: 'bg-purple-500', stroke: '#a855f7' },
      { color: 'text-violet-500', bg: 'bg-violet-500', stroke: '#8b5cf6' },
    ];

    if (totalRevenue === 0) {
      // Fallback if no sales recorded in database yet
      return [
        {
          name: 'Sin ventas registradas',
          percentage: 100,
          ...colorPalettes[0],
        },
      ];
    }

    const categoriesShare = rawCategories.map((r, idx) => {
      const percentage = Math.round((Number(r.subtotal) / totalRevenue) * 100);
      const palette = colorPalettes[idx % colorPalettes.length];
      return {
        name: r.name,
        percentage,
        ...palette,
      };
    });

    return categoriesShare;
  }


  private async getRecentOrders() {
    const orders = await this.orderRepository.find({
      order: { createdAt: 'DESC' },
      take: 5,
      relations: { createdBy: true },
    });

    const statusClassMap = {
      completado:
        'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400',
      pendiente:
        'bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400',
      cancelado:
        'bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400',
    };

    const statusLabelMap = {
      completado: 'Completado',
      pendiente: 'Pendiente',
      cancelado: 'Cancelado',
    };

    return orders.map((o) => {
      // Get relative time
      const diffMs = new Date().getTime() - o.createdAt.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

      let relativeDate = 'Hace unos instantes';
      if (diffMins >= 1 && diffMins < 60) {
        relativeDate = `Hace ${diffMins} min`;
      } else if (diffHours >= 1 && diffHours < 24) {
        relativeDate = `Hace ${diffHours} ${diffHours === 1 ? 'hora' : 'horas'}`;
      } else if (diffHours >= 24) {
        relativeDate = o.createdAt.toLocaleDateString('es-ES', {
          day: '2-digit',
          month: 'short',
        });
      }

      // Generate initials for avatar
      const client = o.clientName.trim();
      const parts = client.split(' ');
      const avatar =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : `${parts[0][0] || 'C'}${parts[0][1] || 'L'}`.toUpperCase();

      return {
        id: o.idShort,
        client,
        avatar,
        email: o.createdBy
          ? `${o.createdBy.firstName.toLowerCase().replace(/\s+/g, '')}.${o.createdBy.lastName.toLowerCase().replace(/\s+/g, '')}@idealo.com`
          : 'ventas@idealo.com',
        date: relativeDate,
        amount: this.formatCurrency(Number(o.total)),
        status: statusLabelMap[o.status] || o.status,
        statusClass:
          statusClassMap[o.status] || 'bg-muted text-muted-foreground',
      };
    });
  }

  private async getDebtors() {
    const debtorsRaw = await this.orderRepository
      .createQueryBuilder('o')
      .select('o.clientName', 'clientName')
      .addSelect('o.phone', 'phone')
      .addSelect('SUM(o.total - o.advancePayment)', 'debt')
      .addSelect('COUNT(o.id)', 'ordersCount')
      .where('o.paymentStatus = :paymentStatus', { paymentStatus: 'debt' })
      .andWhere('o.status != :cancelStatus', { cancelStatus: 'cancelado' })
      .groupBy('o.clientName')
      .addGroupBy('o.phone')
      .orderBy('SUM(o.total - o.advancePayment)', 'DESC')
      .limit(5)
      .getRawMany();

    return debtorsRaw.map((d) => {
      const client = d.clientName.trim();
      const parts = client.split(' ');
      const avatar =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : `${parts[0][0] || 'D'}${parts[0][1] || 'E'}`.toUpperCase();

      return {
        clientName: client,
        phone: d.phone || 'Sin teléfono',
        avatar,
        debt: this.formatCurrency(Number(d.debt)),
        ordersCount: Number(d.ordersCount),
      };
    });
  }
}
