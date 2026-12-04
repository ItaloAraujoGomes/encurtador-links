import { hash32 } from './hash';

interface RingPoint {
  hash: number;
  nodeId: string;
}

export const DEFAULT_VIRTUAL_NODES = 128;

const RING_SIZE = 2 ** 32;

/**
 * Anel de consistent hashing com nós virtuais.
 *
 * Cada nó real ocupa `virtualNodes` posições no anel (hash de "id#i").
 * O dono de uma chave é o primeiro ponto no sentido horário a partir de hash(chave).
 */
export class HashRing {
  private points: RingPoint[] = [];
  private readonly nodeIds = new Set<string>();

  constructor(
    nodeIds: Iterable<string> = [],
    private readonly virtualNodes: number = DEFAULT_VIRTUAL_NODES,
  ) {
    if (!Number.isInteger(virtualNodes) || virtualNodes < 1) {
      throw new Error(`virtualNodes inválido: ${virtualNodes}`);
    }
    for (const nodeId of nodeIds) this.addNode(nodeId);
  }

  /** Ids dos nós reais, em ordem alfabética. */
  get nodes(): string[] {
    return [...this.nodeIds].sort();
  }

  addNode(nodeId: string): void {
    if (this.nodeIds.has(nodeId)) {
      throw new Error(`nó já existe no anel: ${nodeId}`);
    }
    this.nodeIds.add(nodeId);
    for (let i = 0; i < this.virtualNodes; i++) {
      this.points.push({ hash: hash32(`${nodeId}#${i}`), nodeId });
    }
    this.points.sort(comparePoints);
  }

  removeNode(nodeId: string): void {
    if (!this.nodeIds.delete(nodeId)) {
      throw new Error(`nó não existe no anel: ${nodeId}`);
    }
    this.points = this.points.filter((point) => point.nodeId !== nodeId);
  }

  /** Nó dono da chave. */
  getNode(key: string): string {
    if (this.points.length === 0) {
      throw new Error('anel vazio: nenhum nó cadastrado');
    }
    const index = this.firstPointAtOrAfter(hash32(key));
    // Passou do último ponto: dá a volta no anel e o dono é o primeiro.
    return this.points[index % this.points.length].nodeId;
  }

  /** Fração do anel (de 0 a 1) pela qual cada nó é responsável. */
  ownership(): Map<string, number> {
    const result = new Map<string, number>();
    for (const nodeId of this.nodeIds) result.set(nodeId, 0);

    const count = this.points.length;
    for (let i = 0; i < count; i++) {
      const current = this.points[i];
      const previous = this.points[(i - 1 + count) % count];
      // O ponto `current` é dono do arco (previous, current].
      // No primeiro ponto, o arco atravessa o zero do anel.
      const arc =
        i === 0
          ? current.hash + (RING_SIZE - previous.hash)
          : current.hash - previous.hash;
      result.set(current.nodeId, (result.get(current.nodeId) ?? 0) + arc / RING_SIZE);
    }
    return result;
  }

  /** Busca binária: índice do primeiro ponto com hash >= `hash` (pode ser points.length). */
  private firstPointAtOrAfter(hash: number): number {
    let low = 0;
    let high = this.points.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (this.points[middle].hash < hash) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  }
}

/** Ordena por posição no anel; empate (raríssimo) é decidido pelo id do nó. */
function comparePoints(a: RingPoint, b: RingPoint): number {
  if (a.hash !== b.hash) return a.hash - b.hash;
  return a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0;
}