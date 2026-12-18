import { Global, Module } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { AccessDeclarationCheck } from './access-declaration.check';
import { AccessGuard } from './access.guard';
import { AuthenticationService } from './authentication.service';
import { DevLoginController } from './dev-login.controller';

@Global()
@Module({
  imports: [DiscoveryModule],
  controllers: [DevLoginController],
  providers: [
    AuthenticationService,
    AccessDeclarationCheck,
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
  exports: [AuthenticationService],
})
export class AuthModule {}
