import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequestUser } from '../common/types/request-user.type';
import { ConnectionsService } from './connections.service';
import { SendConnectionDto } from './dto/send-connection.dto';

@ApiTags('connections')
@ApiBearerAuth()
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connectionsService: ConnectionsService) {}

  @Post('request')
  sendRequest(
    @CurrentUser() user: RequestUser,
    @Body() dto: SendConnectionDto,
  ) {
    return this.connectionsService.sendRequest(user.id, dto.receiverId);
  }

  @Get('requests')
  getRequests(@CurrentUser() user: RequestUser) {
    return this.connectionsService.getRequests(user.id);
  }

  @Post('requests/:id/accept')
  @HttpCode(HttpStatus.OK)
  acceptRequest(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.connectionsService.acceptRequest(user.id, id);
  }

  @Post('requests/:id/reject')
  @HttpCode(HttpStatus.OK)
  rejectRequest(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.connectionsService.rejectRequest(user.id, id);
  }

  @Delete('requests/:id')
  @HttpCode(HttpStatus.OK)
  cancelRequest(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.connectionsService.cancelRequest(user.id, id);
  }

  @Get()
  getFriends(@CurrentUser() user: RequestUser) {
    return this.connectionsService.getFriends(user.id);
  }

  @Delete(':friendId')
  @HttpCode(HttpStatus.OK)
  removeFriend(
    @CurrentUser() user: RequestUser,
    @Param('friendId') friendId: string,
  ) {
    return this.connectionsService.removeFriend(user.id, friendId);
  }
}
