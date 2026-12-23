import { IsString, MaxLength, MinLength } from 'class-validator';

export class VerifyEmailDto {
  @IsString()
  @MinLength(20)
  @MaxLength(1000)
  token: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}
