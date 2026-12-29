import { Schema, model, Document, Types } from 'mongoose';

export const FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'select', 'boolean', 'file'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface IFieldDef {
  key: string;        // machine key, unique within the type
  label: string;      // shown to the operator
  type: FieldType;
  required: boolean;
  options?: string[]; // for 'select'
  placeholder?: string;
}

export interface IApplicationType extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  category?: string;  // optional service hub/group, e.g. "Financial Services", "RTO Services"
  fields: IFieldDef[];
  requiredDocuments: string[]; // labels of documents the operator must attach, e.g. ["Aadhaar", "PAN"]
  chargePaise: number;         // wallet fee charged to operators on submission (0 = free)
  rejectionFeePaise: number;   // non-refundable fee kept if the application is rejected/cancelled (0 = full refund)
  enabled: boolean;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const fieldSchema = new Schema<IFieldDef>(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    type: { type: String, enum: FIELD_TYPES, required: true },
    required: { type: Boolean, default: false },
    options: [{ type: String }],
    placeholder: { type: String, trim: true },
  },
  { _id: false },
);

const schema = new Schema<IApplicationType>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    description: { type: String, trim: true },
    category: { type: String, trim: true },
    fields: { type: [fieldSchema], default: [] },
    requiredDocuments: [{ type: String, trim: true }],
    chargePaise: { type: Number, default: 0, min: 0 },
    rejectionFeePaise: { type: Number, default: 0, min: 0 },
    enabled: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
schema.set('toJSON', {
  transform: (_doc, ret: Record<string, any>) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const ApplicationType = model<IApplicationType>('ApplicationType', schema);
