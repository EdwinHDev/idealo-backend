/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CustomerService } from './customer.service';
import { Customer } from './entities/customer.entity';
import { BadRequestException } from '@nestjs/common';

describe('CustomerService', () => {
  let service: CustomerService;
  let repoMock: any;

  beforeEach(async () => {
    repoMock = {
      create: jest.fn((dto) => dto),
      save: jest.fn((customer) =>
        Promise.resolve({ id: 'uuid-123', ...customer }),
      ),
      findOneBy: jest.fn(),
      find: jest.fn(),
      remove: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CustomerService,
        {
          provide: getRepositoryToken(Customer),
          useValue: repoMock,
        },
      ],
    }).compile();

    service = module.get<CustomerService>(CustomerService);
  });

  describe('create', () => {
    it('should create a customer successfully', async () => {
      const dto = { fullName: 'Juan Perez', cedula: '12345', phone: '0412' };
      repoMock.findOneBy.mockResolvedValue(null);

      const result = await service.create(dto);
      expect(result.fullName).toBe('Juan Perez');
      expect(result.cedula).toBe('12345');
      expect(repoMock.save).toHaveBeenCalled();
    });

    it('should throw BadRequestException if cedula is duplicate', async () => {
      const dto = { fullName: 'Juan Perez', cedula: '12345' };
      repoMock.findOneBy.mockResolvedValue({
        id: 'other-uuid',
        cedula: '12345',
      });

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException if fullName is missing', async () => {
      const dto = { fullName: '', cedula: '12345' };
      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });
  });
});
