import { Test, type TestingModule } from '@nestjs/testing';
import { AppController } from '../app.controller';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
    }).compile();

    appController = moduleRef.get<AppController>(AppController);
  });

  describe('getStatus', () => {
    it('should return service status payload', () => {
      expect(appController.getStatus()).toEqual({
        service: 'upc-products-api',
        status: 'ok',
      });
    });
  });
});
