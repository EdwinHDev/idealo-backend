import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('Audit Logs (e2e)', () => {
  let app: INestApplication<App>;
  let adminToken: string;
  let regularToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    // 1. Seed admin
    await request(app.getHttpServer()).get('/api/v1/seed/admin').expect(200);

    // 2. Login as admin
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identityType: 'V',
        identity: 21235064,
        password: '123456789*',
      })
      .expect(200);

    adminToken = (loginRes.body as { access_token: string }).access_token;

    // 3. Create a regular user using admin token
    const randomIdentity = Math.floor(10000000 + Math.random() * 90000000);
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Test',
        lastName: 'User',
        identityType: 'V',
        identity: randomIdentity,
        password: 'password123',
      })
      .expect(201);

    // 4. Login as regular user
    const userLoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identityType: 'V',
        identity: randomIdentity,
        password: 'password123',
      })
      .expect(200);

    regularToken = (userLoginRes.body as { access_token: string }).access_token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('should automatically log mutation (POST /raw-materials) and let admin fetch logs', async () => {
    const randomMaterialName = `Material-${Math.random()}`;

    // Create raw material using regular token (regular user should be able to create raw materials if permissions allow, or we can use admin token)
    // Wait, let's see if regular user can create it, or use admin token. Let's use admin token to be sure
    const createMatRes = await request(app.getHttpServer())
      .post('/api/v1/raw-materials')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: randomMaterialName,
        description: 'Test material for audit logging',
        unitOfMeasure: 'Kg',
        minQuantity: 10,
      })
      .expect(201);

    const materialId = (createMatRes.body as { id: string }).id;

    // Wait for the asynchronous interceptor log write to complete
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Admin queries logs
    const logsRes = await request(app.getHttpServer())
      .get('/api/v1/activity-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(logsRes.body)).toBe(true);

    interface LogDetails {
      url: string;
      body: Record<string, any>;
    }

    interface LogUser {
      role: string;
    }

    interface LogEntry {
      module: string;
      action: string;
      resourceId: string | null;
      details: LogDetails;
      user: LogUser;
    }

    const logs = logsRes.body as LogEntry[];

    // Find the log entry for this creation
    const logEntry = logs.find(
      (log) =>
        log.module === 'raw-materials' &&
        log.action === 'CREATE' &&
        log.resourceId === materialId,
    );

    expect(logEntry).toBeDefined();
    if (logEntry) {
      expect(logEntry.details.url).toContain('/raw-materials');
      expect(logEntry.details.body.name).toBe(randomMaterialName);
      expect(logEntry.user).toBeDefined();
      expect(logEntry.user.role).toBe('ADMIN');
    }
  });

  it('should deny access to GET /activity-logs for regular users (403 Forbidden)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/activity-logs')
      .set('Authorization', `Bearer ${regularToken}`)
      .expect(403);
  });

  it('should deny access to GET /activity-logs for unauthenticated requests (401 Unauthorized)', async () => {
    await request(app.getHttpServer()).get('/api/v1/activity-logs').expect(401);
  });
});
