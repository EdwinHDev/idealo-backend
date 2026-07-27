import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from './entities/customer.entity';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { Order } from '../order/entities/order.entity';

@Injectable()
export class CustomerService {
  constructor(
    @InjectRepository(Customer)
    private readonly customerRepository: Repository<Customer>,
  ) {}

  async create(createDto: CreateCustomerDto): Promise<Customer> {
    const fullName = createDto.fullName?.trim();
    if (!fullName) {
      throw new BadRequestException('El nombre del cliente es obligatorio.');
    }

    const cedula = createDto.cedula?.trim() || null;
    if (cedula) {
      const existing = await this.customerRepository.findOneBy({ cedula });
      if (existing) {
        throw new BadRequestException('Ya existe un cliente registrado con esta cédula.');
      }
    }

    const phone = createDto.phone?.trim() || null;
    if (phone) {
      const existingPhone = await this.customerRepository.findOneBy({ phone });
      if (existingPhone) {
        throw new BadRequestException('Ya existe un cliente registrado con este número de teléfono.');
      }
    }

    const customer = this.customerRepository.create({
      fullName,
      cedula,
      phone,
    });

    return await this.customerRepository.save(customer);
  }

  async checkDuplicate(params: {
    phone?: string;
    cedula?: string;
    fullName?: string;
  }): Promise<Customer | null> {
    const phone = params.phone?.trim();
    const cedula = params.cedula?.trim();
    const fullName = params.fullName?.trim();

    if (cedula) {
      const existingByCedula = await this.customerRepository.findOneBy({
        cedula,
      });
      if (existingByCedula) return existingByCedula;
    }

    if (phone) {
      const existingByPhone = await this.customerRepository.findOneBy({
        phone,
      });
      if (existingByPhone) return existingByPhone;
    }

    if (fullName && phone) {
      const existingByNameAndPhone = await this.customerRepository
        .createQueryBuilder('customer')
        .where('LOWER(customer.fullName) = LOWER(:name)', { name: fullName })
        .andWhere('customer.phone = :phone', { phone })
        .getOne();
      if (existingByNameAndPhone) return existingByNameAndPhone;
    }

    return null;
  }

  async findAll(): Promise<Customer[]> {
    return await this.customerRepository.find({
      order: { fullName: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Customer> {
    const customer = await this.customerRepository.findOneBy({ id });
    if (!customer) {
      throw new NotFoundException(`Cliente con ID ${id} no encontrado`);
    }
    return customer;
  }

  async update(id: string, updateDto: UpdateCustomerDto): Promise<Customer> {
    const customer = await this.findOne(id);

    if (updateDto.fullName !== undefined) {
      const trimmedName = updateDto.fullName.trim();
      if (!trimmedName) {
        throw new BadRequestException(
          'El nombre del cliente no puede estar vacío.',
        );
      }
      customer.fullName = trimmedName;
    }

    if (updateDto.cedula !== undefined) {
      const trimmedCedula = updateDto.cedula?.trim() || null;
      if (trimmedCedula && trimmedCedula !== customer.cedula) {
        const existing = await this.customerRepository.findOneBy({
          cedula: trimmedCedula,
        });
        if (existing) {
          throw new BadRequestException(
            'Ya existe otro cliente con esta cédula.',
          );
        }
      }
      customer.cedula = trimmedCedula;
    }

    if (updateDto.phone !== undefined) {
      const trimmedPhone = updateDto.phone?.trim() || null;
      if (trimmedPhone && trimmedPhone !== customer.phone) {
        const existingPhone = await this.customerRepository.findOneBy({
          phone: trimmedPhone,
        });
        if (existingPhone) {
          throw new BadRequestException(
            'Ya existe otro cliente registrado con este número de teléfono.',
          );
        }
      }
      customer.phone = trimmedPhone;
    }

    customer.updatedAt = new Date();
    return await this.customerRepository.save(customer);
  }

  async remove(id: string): Promise<{ success: boolean }> {
    const customer = await this.findOne(id);
    await this.customerRepository.remove(customer);
    return { success: true };
  }

  async search(query: string): Promise<Customer[]> {
    const trimmedQuery = query?.trim();
    if (!trimmedQuery) {
      return await this.findAll();
    }

    return await this.customerRepository
      .createQueryBuilder('customer')
      .where('customer.fullName ILIKE :search', { search: `%${trimmedQuery}%` })
      .orWhere('customer.cedula ILIKE :search', { search: `%${trimmedQuery}%` })
      .orWhere('customer.phone ILIKE :search', { search: `%${trimmedQuery}%` })
      .orderBy('customer.fullName', 'ASC')
      .limit(15)
      .getMany();
  }

  async findOrders(customerId: string): Promise<Order[]> {
    await this.findOne(customerId);
    return await this.customerRepository.manager
      .createQueryBuilder(Order, 'order')
      .leftJoinAndSelect('order.items', 'items')
      .leftJoinAndSelect('items.article', 'article')
      .leftJoinAndSelect('order.payments', 'payments')
      .where('order.customerId = :customerId', { customerId })
      .orderBy('order.createdAt', 'DESC')
      .getMany();
  }
}
