// Modelul central al proiectului (docs/DATA_MODEL.md). O singură definiție pentru tip și validare.
// Din acest document se reconstruiesc planul 2D, scena 3D și bugetul — fără alt catalog.
import { z } from 'zod';

// Fără JIT: Zod ar încerca `new Function` ca să afle dacă eval e permis, iar CSP-ul (vercel.json, fără `unsafe-eval`) ar raporta
// o încălcare chiar dacă excepția e prinsă. Validarea e identică; doar generarea de cod la rulare e dezactivată.
z.config({ jitless: true });

export const CURRENT_VERSION = 2;

/** Limite anti-abuz pentru fișierele importate (nu limite de produs). */
export const MAX_ENTITIES_PER_TABLE = 10_000;
export const MAX_NAME_LENGTH = 200;
/** Plafon pentru dicționarele fără chei-ID (catalog, finisaje, suprascrieri de buget, parametri): mult peste orice proiect real. */
export const MAX_RECORD_ENTRIES = 2_000;

const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype']);

export const IdSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/,
    'ID invalid (1–64 caractere: litere, cifre, . _ : -)',
  )
  .refine((s) => !RESERVED_IDS.has(s), 'ID rezervat');

const MmSchema = z.number().int();
const PosMmSchema = z.number().int().positive();
const MinorSchema = z.number().int();
const BpSchema = z.number().int().min(0).max(100_000);
const HexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'culoare #rrggbb');
const NameSchema = z.string().max(MAX_NAME_LENGTH);
const IsoDateSchema = z.string().min(10).max(40);

/** Tabel `Record<Id, T>` cu limită de mărime; cheia trebuie să fie un ID valid. */
const table = <T extends z.ZodType>(value: T) =>
  z
    .record(IdSchema, value)
    .refine((r) => Object.keys(r).length <= MAX_ENTITIES_PER_TABLE, 'prea multe intrări');

/** Dicționar cu chei text și limită de mărime (cele fără chei-ID nu trec prin `table`). */
const limitedRecord = <K extends z.ZodType<string>, T extends z.ZodType>(key: K, value: T) =>
  z
    .record(key, value)
    .refine((r) => Object.keys(r).length <= MAX_RECORD_ENTRIES, 'prea multe intrări');

const LocalizedTextSchema = z.strictObject({ ro: NameSchema, en: NameSchema.optional() });
const ProvenanceSchema = z.strictObject({
  origin: z.enum(['original', 'external']),
  license: z.string().min(1).max(100),
  author: z.string().max(200).optional(),
  sourceUrl: z.string().max(500).optional(),
});
const RangeSchema = z
  .strictObject({ min: PosMmSchema, max: PosMmSchema })
  .refine((r) => r.min <= r.max, 'min > max');

const ParamSpecSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('number'),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
    default: z.number(),
    unit: z.enum(['mm', 'deg', 'count']),
  }),
  z.strictObject({
    type: z.literal('enum'),
    options: z.array(z.string()).min(1),
    default: z.string(),
  }),
  z.strictObject({ type: z.literal('bool'), default: z.boolean() }),
]);

export const CatalogItemSchema = z.strictObject({
  id: z.string().min(1).max(100),
  version: z.number().int().positive(),
  kind: z.enum(['furniture', 'sanitary', 'mirror', 'lighting', 'decor']),
  category: z.string().max(100),
  name: LocalizedTextSchema,
  defaultSize: z.strictObject({
    widthMm: PosMmSchema,
    depthMm: PosMmSchema,
    heightMm: PosMmSchema,
  }),
  sizeLimits: z.strictObject({ widthMm: RangeSchema, depthMm: RangeSchema, heightMm: RangeSchema }),
  mounting: z.enum(['floor', 'wall', 'ceiling']),
  defaultElevationMm: MmSchema,
  recipe: z.strictObject({ id: z.string().min(1).max(100), version: z.number().int().positive() }),
  paramSpecs: limitedRecord(z.string().max(100), ParamSpecSchema),
  defaultColorHex: HexSchema.optional(),
  reference: z
    .strictObject({
      priceMinor: MinorSchema.min(0),
      currency: z.string().length(3),
      vatIncluded: z.boolean(),
      origin: z.enum(['demo', 'user']),
    })
    .optional(),
  tags: z.array(z.string().max(50)).max(50).optional(),
  provenance: ProvenanceSchema,
});

/** Tipuri de suprafață pe care se poate aplica un material. */
export const FINISH_SURFACES = ['floor', 'wall', 'object'] as const;
export type FinishSurface = (typeof FINISH_SURFACES)[number];
/** Zonele finisabile ale unui obiect (rolurile de culoare ale rețetelor, grupate): corp, fronturi/accente, blat/lemn/cadru, metal. */
export const OBJECT_FINISH_SLOTS = ['body', 'front', 'top', 'metal'] as const;
export type ObjectFinishSlot = (typeof OBJECT_FINISH_SLOTS)[number];
/** Modele procedurale de textură (generate local, deterministe după `seed`). */
export const TEXTURE_PATTERNS = [
  'tile_grid',
  'plank',
  'marble_tile',
  'speckle',
  'flagstone',
  'wallpaper',
  'brushed',
] as const;

const AppearanceSchema = z.strictObject({
  baseColorHex: HexSchema,
  roughness: z.number().min(0).max(1),
  /** 0 = dielectric, 1 = metal. Lipsă = 0. */
  metalness: z.number().min(0).max(1).optional(),
  /** Transparență (sticlă). Lipsă = opac. */
  opacity: z.number().min(0.05).max(1).optional(),
  texture: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('solid') }),
    z.strictObject({
      type: z.literal('procedural'),
      pattern: z.enum(TEXTURE_PATTERNS),
      groutColorHex: HexSchema,
      offsetPct: z.union([z.literal(0), z.literal(33), z.literal(50)]),
      toneVariation: z.number().min(0).max(1),
      seed: z.number().int(),
    }),
  ]),
});

export const FinishSchema = z
  .strictObject({
    id: z.string().min(1).max(100),
    version: z.number().int().positive(),
    /**
     * `tile`/`wall_tile`/`parquet`/`paint`: finisaje cu parametri de calcul (rost, vopsea). `surface`: suprafață generică la m²
     * (beton, piatră, tapet, lemn, metal, sticlă). `furniture`: finisaj de mobilier, preț pe bucată (supliment față de prețul obiectului).
     */
    kind: z.enum(['tile', 'wall_tile', 'parquet', 'paint', 'surface', 'furniture']),
    /** Categoria de afișare în panou (id ASCII); lipsă = derivată din `kind`. */
    category: z.string().max(60).optional(),
    /** Tipurile de suprafață compatibile; lipsă = derivate din `kind` (obligatoriu pentru `surface`/`furniture`). */
    surfaces: z.array(z.enum(FINISH_SURFACES)).min(1).max(3).optional(),
    name: LocalizedTextSchema,
    appearance: AppearanceSchema,
    priceUnit: z.enum(['m2', 'box', 'piece', 'liter', 'can']),
    unitPriceMinor: MinorSchema.min(0),
    priceOrigin: z.enum(['demo', 'user']),
    vatBp: BpSchema.optional(),
    tile: z
      .strictObject({
        pieceWidthMm: PosMmSchema,
        pieceHeightMm: PosMmSchema,
        groutMm: z.number().int().min(0),
        piecesPerBox: z.number().int().positive().optional(),
        boxCoverageM2: z.number().positive().optional(),
      })
      .optional(),
    paint: z
      .strictObject({
        coverageM2PerLiter: z.number().positive(),
        coats: z.number().int().positive(),
        canVolumeLiters: z.number().positive(),
      })
      .optional(),
    defaultWastePct: z.number().min(0).max(100),
    provenance: ProvenanceSchema,
  })
  .superRefine((f, ctx) => {
    const generic = f.kind === 'surface' || f.kind === 'furniture';
    const isPaint = f.kind === 'paint';
    if (generic) {
      if (f.tile || f.paint)
        ctx.addIssue({ code: 'custom', message: '„surface”/„furniture” nu au `tile` sau `paint`' });
      if (!f.surfaces)
        ctx.addIssue({ code: 'custom', message: '„surface”/„furniture” cer `surfaces`' });
      if (f.kind === 'surface' && f.priceUnit !== 'm2')
        ctx.addIssue({ code: 'custom', message: 'suprafața generică se tarifează la m²' });
      if (f.kind === 'furniture' && f.priceUnit !== 'piece')
        ctx.addIssue({ code: 'custom', message: 'finisajul de mobilier se tarifează pe bucată' });
      return;
    }
    if (isPaint && (!f.paint || f.tile))
      ctx.addIssue({ code: 'custom', message: 'vopseaua cere `paint` și nu `tile`' });
    if (!isPaint && (!f.tile || f.paint))
      ctx.addIssue({
        code: 'custom',
        message: 'gresia/faianța/parchetul cer `tile` și nu `paint`',
      });
  });

const SettingsSchema = z.strictObject({
  currency: z.string().length(3),
  pricesIncludeVat: z.boolean(),
  defaultVatBp: BpSchema,
  contingencyBp: BpSchema,
  defaultWallHeightMm: PosMmSchema,
  defaultWallThicknessMm: PosMmSchema.refine((n) => n % 2 === 0, 'grosimea trebuie să fie pară'),
  gridMm: PosMmSchema,
  openingEdgeMarginMm: z.number().int().min(0),
  openingGapMm: z.number().int().min(0),
  displayUnit: z.enum(['mm', 'cm', 'm']),
});

const FinishTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('roomFloor'), roomId: IdSchema }),
  z.strictObject({
    kind: z.literal('wallSide'),
    wallId: IdSchema,
    side: z.enum(['left', 'right']),
  }),
  z.strictObject({
    kind: z.literal('objectSlot'),
    objectId: IdSchema,
    slot: z.enum(OBJECT_FINISH_SLOTS),
  }),
]);

/** Proprietăți specifice APLICĂRII (nu definiției materialului): culoare, scara și rotația texturii, rugozitate. */
export const FinishLookSchema = z.strictObject({
  colorHex: HexSchema.optional(),
  textureScale: z.number().min(0.25).max(4).optional(),
  textureRotationDeg: z.number().min(0).lt(360).optional(),
  roughness: z.number().min(0).max(1).optional(),
});

const QuantityBindingSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('roomFloorArea'), roomId: IdSchema }),
  z.strictObject({ kind: z.literal('assignmentArea'), assignmentId: IdSchema }),
  z.strictObject({ kind: z.literal('roomWallArea'), roomId: IdSchema }),
]);

export const BUDGET_CATEGORIES = [
  'furniture',
  'sanitary',
  'mirror',
  'lighting',
  'decor',
  'flooring',
  'wall_finish',
  'paint',
  'labor',
  'transport',
  'other',
] as const;
export type BudgetCategory = (typeof BUDGET_CATEGORIES)[number];
export const UNITS = ['buc', 'm2', 'ml', 'l', 'cutie', 'doza', 'h', 'zi', 'lot'] as const;
export type Unit = (typeof UNITS)[number];

export const LineOverrideSchema = z.strictObject({
  unitPriceMinor: MinorSchema.min(0).optional(),
  quantity: z.number().min(0).optional(),
  vatBp: BpSchema.optional(),
  excluded: z.boolean().optional(),
  note: z.string().max(1000).optional(),
});

export const ManualLineSchema = z.strictObject({
  id: IdSchema,
  category: z.enum(BUDGET_CATEGORIES),
  description: NameSchema,
  roomId: IdSchema.nullable().optional(),
  unit: z.enum(UNITS),
  quantity: z.number().min(0),
  binding: QuantityBindingSchema.optional(),
  unitPriceMinor: MinorSchema.min(0),
  vatBp: BpSchema,
  excluded: z.boolean().optional(),
  note: z.string().max(1000).optional(),
});

export const CUSTOM_PART_KINDS = [
  'horizontal',
  'vertical',
  'back',
  'door_left',
  'door_right',
  'door_double',
  'door_sliding',
  'door_glass',
  'drawer',
  'rod',
  'leg',
  'handle',
  'filler',
] as const;
export type CustomPartKind = (typeof CUSTOM_PART_KINDS)[number];

export const CUSTOM_PART_ROLES = ['body', 'front', 'top', 'back', 'hardware'] as const;
export type CustomPartRole = (typeof CUSTOM_PART_ROLES)[number];

export const GRAIN_DIRECTIONS = ['length', 'width', 'none'] as const;
export type GrainDirection = (typeof GRAIN_DIRECTIONS)[number];

export const EDGE_BAND_THICKNESSES = ['none', '0.4', '2'] as const;
export type EdgeBandThickness = (typeof EDGE_BAND_THICKNESSES)[number];

export const DOOR_OVERLAYS = ['full', 'half', 'inset'] as const;
export type DoorOverlay = (typeof DOOR_OVERLAYS)[number];

export const DRAWER_SYSTEMS = ['pal_box', 'metalbox_16'] as const;
export type DrawerSystem = (typeof DRAWER_SYSTEMS)[number];

export const PART_CUTOUT_KINDS = [
  'hob',
  'sink',
  'siphon_u',
  'socket',
  'pipe',
  'led_channel',
  'plinth_notch',
] as const;
export type PartCutoutKind = (typeof PART_CUTOUT_KINDS)[number];

export const CustomPartCutoutSchema = z.strictObject({
  id: IdSchema,
  kind: z.enum(PART_CUTOUT_KINDS),
  label: NameSchema.optional(),
  xMm: MmSchema,
  yMm: MmSchema,
  widthMm: PosMmSchema,
  heightMm: PosMmSchema,
  depthMm: PosMmSchema.optional(),
});
export type CustomPartCutout = z.infer<typeof CustomPartCutoutSchema>;

export const CustomPartEdgesSchema = z.strictObject({
  front: z.enum(EDGE_BAND_THICKNESSES),
  back: z.enum(EDGE_BAND_THICKNESSES),
  left: z.enum(EDGE_BAND_THICKNESSES),
  right: z.enum(EDGE_BAND_THICKNESSES),
});
export type CustomPartEdges = z.infer<typeof CustomPartEdgesSchema>;

export const CustomAssemblyPartSchema = z.strictObject({
  id: IdSchema,
  name: NameSchema,
  kind: z.enum(CUSTOM_PART_KINDS),
  role: z.enum(CUSTOM_PART_ROLES),
  x: MmSchema,
  y: MmSchema,
  z: MmSchema,
  widthMm: PosMmSchema,
  heightMm: PosMmSchema,
  depthMm: PosMmSchema,
  thicknessMm: PosMmSchema,
  rotationDeg: z.union([z.literal(0), z.literal(90)]),
  materialId: z.string().min(1).max(100).optional(),
  grain: z.enum(GRAIN_DIRECTIONS),
  edges: CustomPartEdgesSchema,
  backMount: z.enum(['applied', 'grooved']).optional(),
  handleStyle: z.enum(['bar', 'gola', 'push']).optional(),
  glassMaterialId: z.string().min(1).max(100).optional(),
  frontGapMm: z.number().int().min(0).max(20).optional(),
  locked: z.boolean().optional(),
  /** Tip aplicare ușă: aplicată (full), semi-aplicată (half) sau îngropată (inset). */
  doorOverlay: z.enum(DOOR_OVERLAYS).optional(),
  /** Unghi deschidere balama (110°, 155°, 165°). */
  hingeAngleDeg: z.union([z.literal(110), z.literal(155), z.literal(165)]).optional(),
  /** Tip cutie sertar: PAL 18 mm sau Metalbox (Tandembox/Legrabox cu fund+spate 16 mm). */
  drawerSystem: z.enum(DRAWER_SYSTEMS).optional(),
  /** Grup de continuitate de fibră (ex. 'G1') pentru tăiere consecutivă din aceeași fâșie. */
  grainGroup: z.string().max(40).optional(),
  /** Diferență de înălțime stânga-dreapta (mm) pentru plăci tăiate oblic / sub scară / mansardă. */
  topSlopeMm: z.number().int().min(-2000).max(2000).optional(),
  /** Decupaje tehnologice pe piesă (plită, chiuvetă, sifon U, priză, țeavă, canal LED, decupaj plintă). */
  cutouts: z.array(CustomPartCutoutSchema).max(20).optional(),
});
export type CustomAssemblyPart = z.infer<typeof CustomAssemblyPartSchema>;

export const WorkshopOffcutSchema = z.strictObject({
  id: IdSchema,
  materialId: z.string().min(1).max(100),
  thicknessMm: PosMmSchema,
  lengthMm: PosMmSchema,
  widthMm: PosMmSchema,
  qty: z.number().int().min(1).max(100),
});
export type WorkshopOffcut = z.infer<typeof WorkshopOffcutSchema>;

export const WorkshopSettingsSchema = z.strictObject({
  /** Scade grosimea cantului ABS din cota de tăiere. */
  deductEdgeBand: z.boolean().optional(),
  /** Prefrezare mașină de căntuit (0, 1 sau 2 mm per muchie căntuită). */
  preMillingMm: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  /** Grosime pânză circular (mm, implicit 4 mm). */
  sawKerfMm: z.number().min(1).max(10).optional(),
  /** Margine de îndreptare perimetrală coală (mm, implicit 10 mm). */
  sheetTrimMm: z.number().int().min(0).max(50).optional(),
  /** Preferință direcție tăiere ghilotină pe circular. */
  cutDirection: z.enum(['auto', 'length', 'width']).optional(),
  /** Dimensiuni maxime transport (casa scării / lift) pentru verificare automată. */
  stairMaxLengthMm: PosMmSchema.optional(),
  stairMaxWidthMm: PosMmSchema.optional(),
  /** Putere bandă LED (W/ml, implicit 12 W/ml). */
  ledWattsPerM: z.number().min(2).max(40).optional(),
  /** Adaos comercial / marjă profit (%) pentru Oferta Client. */
  markupPct: z.number().min(0).max(300).optional(),
  /** Tarif manoperă atelier/montaj (bani RON / oră). */
  laborHourRateMinor: MinorSchema.min(0).optional(),
  /** Ore estimate manoperă + montaj. */
  estimatedHours: z.number().min(0).max(500).optional(),
  /** Suprascrieri proprii de preț per m² (bani RON) cheie = materialId. */
  materialPriceOverrides: limitedRecord(z.string().max(100), MinorSchema.min(0)).optional(),
});
export type WorkshopSettings = z.infer<typeof WorkshopSettingsSchema>;

export const SiteMeasurementSchema = z.strictObject({
  widthTopMm: PosMmSchema,
  widthMidMm: PosMmSchema,
  widthBotMm: PosMmSchema,
  heightLeftMm: PosMmSchema,
  heightMidMm: PosMmSchema,
  heightRightMm: PosMmSchema,
  depthLeftMm: PosMmSchema,
  depthRightMm: PosMmSchema,
  cornerAngleDeg: z.number().min(70).max(110).optional(),
  plinthHeightMm: z.number().int().min(0).max(300).optional(),
  plinthDepthMm: z.number().int().min(0).max(100).optional(),
});
export type SiteMeasurement = z.infer<typeof SiteMeasurementSchema>;

export const CustomAssemblyDefaultsSchema = z.strictObject({
  bodyMaterialId: z.string().min(1).max(100),
  frontMaterialId: z.string().min(1).max(100),
  topMaterialId: z.string().min(1).max(100),
  backMaterialId: z.string().min(1).max(100),
  hardwareMaterialId: z.string().min(1).max(100),
  defaultThicknessMm: PosMmSchema,
  frontGapMm: z.number().int().min(0).max(20),
});
export type CustomAssemblyDefaults = z.infer<typeof CustomAssemblyDefaultsSchema>;

export const CustomAssemblySchema = z.strictObject({
  version: z.literal(1),
  templateId: z.string().max(80).optional(),
  size: z.strictObject({
    widthMm: PosMmSchema,
    depthMm: PosMmSchema,
    heightMm: PosMmSchema,
  }),
  defaults: CustomAssemblyDefaultsSchema,
  parts: z.array(CustomAssemblyPartSchema).max(500),
  workshop: WorkshopSettingsSchema.optional(),
  offcuts: z.array(WorkshopOffcutSchema).max(100).optional(),
  siteMeasure: SiteMeasurementSchema.optional(),
});
export type CustomAssembly = z.infer<typeof CustomAssemblySchema>;

export const ProjectDocumentSchema = z.strictObject({
  schemaVersion: z.literal(CURRENT_VERSION),
  id: IdSchema,
  name: NameSchema,
  createdAt: IsoDateSchema,
  updatedAt: IsoDateSchema,
  settings: SettingsSchema,
  levels: table(
    z.strictObject({
      id: IdSchema,
      name: NameSchema,
      elevationMm: MmSchema,
      ceilingHeightMm: PosMmSchema,
    }),
  ),
  nodes: table(z.strictObject({ id: IdSchema, levelId: IdSchema, x: MmSchema, y: MmSchema })),
  walls: table(
    z.strictObject({
      id: IdSchema,
      levelId: IdSchema,
      startNodeId: IdSchema,
      endNodeId: IdSchema,
      thicknessMm: PosMmSchema.refine(
        (n) => n % 2 === 0,
        'grosimea trebuie să fie un număr PAR de mm',
      ),
      heightMm: PosMmSchema,
      baseOffsetMm: MmSchema,
    }),
  ),
  openings: table(
    z.strictObject({
      id: IdSchema,
      wallId: IdSchema,
      type: z.enum(['door', 'window']),
      offsetMm: MmSchema,
      widthMm: PosMmSchema,
      heightMm: PosMmSchema,
      sillHeightMm: z.number().int().min(0),
      swing: z
        .strictObject({ hinge: z.enum(['start', 'end']), side: z.enum(['left', 'right']) })
        .optional(),
      catalogItemId: z.string().max(100).optional(),
    }),
  ),
  rooms: table(
    z.strictObject({
      id: IdSchema,
      levelId: IdSchema,
      name: NameSchema,
      type: z.enum([
        'living',
        'bedroom',
        'kitchen',
        'bathroom',
        'hall',
        'office',
        'storage',
        'other',
      ]),
      nodeLoop: z.array(IdSchema).min(3).max(500),
      ceilingHeightMm: PosMmSchema.optional(),
    }),
  ),
  objects: table(
    z.strictObject({
      id: IdSchema,
      levelId: IdSchema,
      catalogItemId: z.string().min(1).max(100),
      name: NameSchema.optional(),
      position: z.strictObject({ x: MmSchema, y: MmSchema }),
      elevationMm: MmSchema,
      rotationDeg: z.number().min(0).lt(360),
      mirrored: z.boolean().optional(),
      size: z.strictObject({ widthMm: PosMmSchema, depthMm: PosMmSchema, heightMm: PosMmSchema }),
      params: limitedRecord(
        z.string().max(100),
        z.union([z.number(), z.string().max(200), z.boolean()]),
      ),
      colorHex: HexSchema.optional(),
      wallId: IdSchema.optional(),
      note: z.string().max(1000).optional(),
      customAssembly: CustomAssemblySchema.optional(),
    }),
  ),
  finishAssignments: table(
    z.strictObject({
      id: IdSchema,
      target: FinishTargetSchema,
      finishId: z.string().min(1).max(100),
      wastePct: z.number().min(0).max(100),
      coveredHeightMm: PosMmSchema.optional(),
      fromHeightMm: z.number().int().min(0).optional(),
      layout: z.enum(['straight', 'diagonal']).optional(),
      look: FinishLookSchema.optional(),
    }),
  ),
  catalogSnapshot: z.strictObject({
    items: limitedRecord(z.string().min(1).max(100), CatalogItemSchema),
    finishes: limitedRecord(z.string().min(1).max(100), FinishSchema),
  }),
  budget: z.strictObject({
    overrides: limitedRecord(z.string().min(1).max(120), LineOverrideSchema),
    manualLines: table(ManualLineSchema),
  }),
});

export type ProjectDocument = z.infer<typeof ProjectDocumentSchema>;
export type CatalogItem = z.infer<typeof CatalogItemSchema>;
export type Finish = z.infer<typeof FinishSchema>;
export type Level = ProjectDocument['levels'][string];
export type PlanNode = ProjectDocument['nodes'][string];
export type Wall = ProjectDocument['walls'][string];
export type Opening = ProjectDocument['openings'][string];
export type Room = ProjectDocument['rooms'][string];
export type PlacedObject = ProjectDocument['objects'][string];
export type FinishAssignment = ProjectDocument['finishAssignments'][string];
export type FinishTarget = FinishAssignment['target'];
export type FinishLook = z.infer<typeof FinishLookSchema>;
export type LineOverride = z.infer<typeof LineOverrideSchema>;
export type ManualLine = z.infer<typeof ManualLineSchema>;
export type ProjectSettings = ProjectDocument['settings'];
export type WallSide = 'left' | 'right';

export const RoomcraftFileSchema = z.strictObject({
  format: z.literal('roomcraft'),
  formatVersion: z.number().int(),
  exportedAt: IsoDateSchema,
  generator: z.strictObject({ app: z.string().max(100), version: z.string().max(50) }),
  project: z.unknown(),
  assets: z.array(z.unknown()).max(0, 'asset-urile nu sunt suportate în versiunea 1'),
});
export type RoomcraftFile = z.infer<typeof RoomcraftFileSchema>;
