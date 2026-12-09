import { Controller, Get } from '@nestjs/common';

export interface RootStatusResponse {
  service: string;
  status: string;
}

@Controller()
export class AppController {
  @Get()
  getStatus(): RootStatusResponse {
    return {
      service: 'upc-products-api',
      status: 'ok',
    };
  }
}
