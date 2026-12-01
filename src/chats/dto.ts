import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export const MAX_GROUP_MEMBERS = 256;

export class CreateChatDto {
  @IsUUID()
  userAId!: string;

  @IsUUID()
  userBId!: string;
}

export class CreateGroupChatDto {
  @IsUUID()
  creatorId!: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  /** The other members. The creator is added automatically. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_GROUP_MEMBERS)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  memberIds!: string[];
}

export class AddMemberDto {
  /** The member who is adding someone. */
  @IsUUID()
  requesterId!: string;

  /** The user being added. */
  @IsUUID()
  userId!: string;
}

export class RemoveMemberQuery {
  /** The member asking for the removal (the user themself, to leave, or the group creator). */
  @IsUUID()
  requesterId!: string;
}
