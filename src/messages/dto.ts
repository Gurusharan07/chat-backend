import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export const MAX_MESSAGE_LENGTH = 4000;
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class SendMessageDto {
  @IsUUID()
  senderId!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_MESSAGE_LENGTH)
  text!: string;
}

export class EditMessageDto {
  @IsUUID()
  userId!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_MESSAGE_LENGTH)
  text!: string;
}

export class UserActionDto {
  @IsUUID()
  userId!: string;
}

export class LastSeenDto {
  @IsUUID()
  userId!: string;

  @IsString()
  @IsNotEmpty()
  messageId!: string;
}

export class ListMessagesQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;

  /** Message id to page backwards from: returns messages older than it. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  before?: string;
}

export class DeleteMessageQuery {
  @IsUUID()
  userId!: string;
}
