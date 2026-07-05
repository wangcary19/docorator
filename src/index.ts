export { Doc, doc } from './decorator.js';
export type { DocDecorator } from './decorator.js';
export { tagDoc, tagMemberDoc } from './tag.js';
export {
  clearDocRegistry,
  getAllDocs,
  getDocs,
  getMemberDocs,
  getTaggedMembers,
  hasDocs,
} from './registry.js';
export { classifyRef } from './classify.js';
export { resolveRef } from './resolve.js';
export type { ResolveOptions } from './resolve.js';
export type { DocEntry, DocKind, DocMeta, DocSite, DocTag, QueryOptions } from './types.js';
