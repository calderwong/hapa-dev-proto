export type EntityKind='card'|'avatar'|'deck'|'set'|'process'|'node'|'live-source';
export interface EntityRef{schema:'hapa.entity-ref.v1';kind:EntityKind;id:string;ownerNodeId?:string;revision?:string;availability?:'available'|'unavailable'|'degraded';label?:string;source?:string}
export interface FormationManifest{schema:'hapa.formation.v1';id:string;name:string;revision:number;members:Array<{entity:EntityRef;role?:string;groupId?:string;pose:{x:number;y:number;z:number}}>}
export const SDK_VERSION:string;export const ENTITY_REF_SCHEMA:string;export const FORMATION_SCHEMA:string;export const SDK_PROTOCOL:string;
export const CANONICAL_PROTOCOL:string;export const CANONICAL_ENTITY_REF_SCHEMA:string;export const CANONICAL_FORMATION_SCHEMA:string;
export type {EntityRef as CanonicalEntityRef,Formation as CanonicalFormation,Placement as CanonicalPlacement,ResponsibilityBinding as CanonicalResponsibilityBinding,RuntimeContext as CanonicalRuntimeContext} from '@hapa/overcard/core';
export function validateEntityRef(value:unknown):string[];export function validateFormation(value:unknown):string[];
export function negotiatePlacementProtocol(remote:{schemas?:string[];protocols?:string[]}):{compatible:boolean;protocol:string|null;sharedSchemas:string[];reason:string};
export function exportFormation(manifest:FormationManifest):string;export function importFormation(raw:string|unknown):FormationManifest;
export function createFormationDeepLink(input:{nodeId?:string;formationId:string;revision?:number;surface?:string}):string;export function parseFormationDeepLink(input:string):{nodeId:string;formationId:string;revision?:number;surface:string};
export class PlacementRegistry{registerSlot(value:any):void;registerProcess(value:any):void;registerRenderer(value:any):void;registerBehavior(value:any):void;capabilities():any}
