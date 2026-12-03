import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RequestForgotPasswordDto {
  @IsEmail()
  email: string;

  @IsString()
  Businessphone: string;

  @IsString()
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


