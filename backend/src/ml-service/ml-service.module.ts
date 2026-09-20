import { Global, Module } from '@nestjs/common';
import { MlServiceClient } from './ml-service.client';

@Global()
@Module({
  providers: [MlServiceClient],
  exports: [MlServiceClient],
})
export class MlServiceModule {}
