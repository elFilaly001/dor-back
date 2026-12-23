import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { normalizeName, normalizePhone } from '../utils/normalize';

export class RequestForgotPasswordDto {
  @IsEmail()
  email: string;

  @Transform(({ value }) => normalizePhone(value))
  @IsString()
  @MaxLength(30)
  Businessphone: string;

  @Transform(({ value }) => normalizeName(value))
  @IsString()
  @MaxLength(100)
  BusinessName: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(20)
  @MaxLength(300)
  token: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}
