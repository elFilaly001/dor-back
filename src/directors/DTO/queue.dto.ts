import { IsString, MaxLength, MinLength } from 'class-validator';

// No business id, prefix or slug here: the token and the server decide them.
export class CreateQueueDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;
}
