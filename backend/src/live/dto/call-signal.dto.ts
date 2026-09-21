import { ApiProperty } from '@nestjs/swagger';
import { IsObject, IsUUID } from 'class-validator';

/** `call.offer` / `call.answer`: the backend relays `sdp` verbatim to the other
 * participant and never parses it (PROJECT.md §2.6.2.1) — validated only as an
 * object, not its internal RTCSessionDescriptionInit shape. */
export class CallSdpDto {
  @ApiProperty({ description: 'The conversation this call happens in' })
  @IsUUID()
  roomId!: string;

  @ApiProperty({
    description: 'Opaque RTCSessionDescriptionInit, relayed as-is',
  })
  @IsObject()
  sdp!: Record<string, unknown>;
}

/** `call.ice-candidate`: same opaque-relay treatment as `CallSdpDto`. */
export class CallIceCandidateDto {
  @ApiProperty({ description: 'The conversation this call happens in' })
  @IsUUID()
  roomId!: string;

  @ApiProperty({ description: 'Opaque RTCIceCandidateInit, relayed as-is' })
  @IsObject()
  candidate!: Record<string, unknown>;
}
