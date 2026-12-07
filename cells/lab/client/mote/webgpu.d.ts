/**
 * The little of WebGPU Mote uses, loosely typed (the lab has no @webgpu/types; TypeScript's DOM library has none yet
 * at this target).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
type GPU = { requestAdapter(o?: any): Promise<GPUAdapter | null> };
type GPUAdapter = { requestDevice(o?: any): Promise<GPUDevice>; info?: any; limits: any };
type GPUDevice = any;
type GPUBuffer = any;
type GPUComputePipeline = any;
type GPUBindGroup = any;
declare const GPUBufferUsage: { MAP_READ: number; MAP_WRITE: number; COPY_SRC: number; COPY_DST: number; INDEX: number; VERTEX: number; UNIFORM: number; STORAGE: number; INDIRECT: number; QUERY_RESOLVE: number };
declare const GPUShaderStage: { VERTEX: number; FRAGMENT: number; COMPUTE: number };
declare const GPUMapMode: { READ: number; WRITE: number };
