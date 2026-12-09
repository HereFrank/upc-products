import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateProductDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  upcDescription!: string;

  @IsString()
  @IsNotEmpty()
  upcCode!: string;

  @IsString()
  @IsNotEmpty()
  categoryCode!: string;

  @IsString()
  @IsNotEmpty()
  subCategoryCode!: string;
}
