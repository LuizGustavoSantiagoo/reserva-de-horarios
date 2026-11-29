import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ArenaService } from '../arena/arena.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminCourtDto, CreatedCourtDto } from './dto/admin-court.dto.js';
import type { CourtDto } from './dto/court.dto.js';

const PUBLIC_FIELDS = { id: true, name: true } as const;

const CREATED_FIELDS = {
  id: true,
  arenaId: true,
  name: true,
  isActive: true,
} as const;

const ADMIN_FIELDS = { id: true, name: true, isActive: true } as const;

const COURT_NAME_TAKEN = 'Já existe uma quadra com este nome.';

@Injectable()
export class CourtsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly arena: ArenaService,
  ) {}

  /** Quadras ativas, por nome. Quadra inativa não aparece para o cliente. */
  listActive(): Promise<CourtDto[]> {
    return this.prisma.court.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: PUBLIC_FIELDS,
    });
  }

  /** A quadra, se existir e estiver ativa; senão, `null`. */
  findActive(id: string): Promise<CourtDto | null> {
    return this.prisma.court.findFirst({
      where: { id, isActive: true },
      select: PUBLIC_FIELDS,
    });
  }

  /** A quadra, ativa ou inativa, se existir; senão, `null`. */
  findById(id: string): Promise<AdminCourtDto | null> {
    return this.prisma.court.findUnique({
      where: { id },
      select: ADMIN_FIELDS,
    });
  }

  /**
   * Cadastra uma quadra ativa ligada à arena única; o cliente nunca informa a
   * arena. O nome chega sem espaços nas pontas (DTO) e não pode repetir o de outra
   * quadra da arena, ativa ou inativa, sem diferenciar maiúsculas (409). A janela
   * de corrida entre a checagem e a gravação é aceita: só o ADMIN cadastra quadra.
   */
  async create(name: string): Promise<CreatedCourtDto> {
    const arenaId = await this.arena.findId();
    await this.ensureNameAvailable(arenaId, name);
    return this.prisma.court.create({
      data: { arenaId, name },
      select: CREATED_FIELDS,
    });
  }

  /**
   * Troca o nome de uma quadra, ativa ou inativa, sem mexer em `isActive`. Id que
   * não existe → 404. O nome não pode repetir o de **outra** quadra da arena (409);
   * renomear para o próprio nome, mesmo trocando maiúsculas, não é conflito.
   */
  async rename(id: string, name: string): Promise<AdminCourtDto> {
    const court = await this.prisma.court.findUnique({
      where: { id },
      select: { arenaId: true },
    });
    if (!court) throw new NotFoundException('quadra não encontrada');
    await this.ensureNameAvailable(court.arenaId, name, id);
    return this.prisma.court.update({
      where: { id },
      data: { name },
      select: ADMIN_FIELDS,
    });
  }

  /**
   * 409 se outra quadra da arena, ativa ou inativa, já usa o nome, sem diferenciar
   * maiúsculas. `exceptId` tira da comparação a própria quadra, na renomeação.
   */
  private async ensureNameAvailable(
    arenaId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const taken = await this.prisma.court.findFirst({
      where: {
        arenaId,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { NOT: { id: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (taken) throw new ConflictException(COURT_NAME_TAKEN);
  }
}
