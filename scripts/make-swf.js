'use strict';

/**
 * 生成一个极简 SWF：550x400 的红色矩形（带描边），
 * 用来验证浏览器内置的 Flash 引擎是否真的在解析并渲染 SWF。
 * 纯手工按 SWF 规范拼字节，不依赖任何 Flash 工具链。
 *
 * 环境变量：
 *   SWF_BG   背景色，如 "ffffff"
 *   SWF_OUT  输出路径
 */
const fs = require('fs');
const path = require('path');

class BitWriter {
  constructor() {
    this.bytes = [];
    this.cur = 0;
    this.n = 0;
  }
  bit(b) {
    this.cur = (this.cur << 1) | (b ? 1 : 0);
    this.n += 1;
    if (this.n === 8) {
      this.bytes.push(this.cur & 0xff);
      this.cur = 0;
      this.n = 0;
    }
  }
  bits(value, count) {
    for (let i = count - 1; i >= 0; i -= 1) this.bit((value >> i) & 1);
  }
  signed(value, count) {
    const v = value < 0 ? (1 << count) + value : value;
    this.bits(v, count);
  }
  raw(list) {
    list.forEach((b) => this.bits(b & 0xff, 8));
  }
  u16le(value) {
    this.raw([value & 0xff, (value >> 8) & 0xff]);
  }
  flush() {
    if (this.n > 0) {
      this.cur <<= 8 - this.n;
      this.bytes.push(this.cur & 0xff);
      this.cur = 0;
      this.n = 0;
    }
    return Buffer.from(this.bytes);
  }
}

const STAGE_W = 11000; // 550px，单位 twips
const STAGE_H = 8000; // 400px

function rectBits(w, h) {
  const bw = new BitWriter();
  const nbits = 15;
  bw.bits(nbits, 5);
  bw.signed(0, nbits);
  bw.signed(0, nbits);
  bw.signed(w, nbits);
  bw.signed(h, nbits);
  return bw.flush();
}

function tag(type, body) {
  const header = Buffer.alloc(2);
  header.writeUInt16LE((type << 6) | (body.length & 0x3f), 0);
  return Buffer.concat([header, body]);
}

const bgHex = (process.env.SWF_BG || 'ffffff').replace('#', '');
const bgTag = tag(
  9,
  Buffer.from([parseInt(bgHex.slice(0, 2), 16), parseInt(bgHex.slice(2, 4), 16), parseInt(bgHex.slice(4, 6), 16)])
);

/* ---------------- DefineShape (type 2) ---------------- */
const shape = new BitWriter();
shape.u16le(1); // ShapeId = 1
rectBits(STAGE_W, STAGE_H).forEach((b) => shape.bits(b, 8));

// 填充样式：1 个纯色
shape.bits(1, 8);
shape.bits(0x00, 8);
shape.raw([0xd9, 0x30, 0x25]);

// 描边样式：1 条 20 twips 的深色线
shape.bits(1, 8);
shape.u16le(20);
shape.raw([0x20, 0x20, 0x20]);

shape.bits(1, 4); // NumFillBits
shape.bits(1, 4); // NumLineBits

// StyleChangeRecord
shape.bit(0);
shape.bits(0, 1); // StateNewStyles
shape.bits(1, 1); // StateLineStyle
shape.bits(1, 1); // StateFillStyle1
shape.bits(1, 1); // StateFillStyle0
shape.bits(1, 1); // StateMoveTo
shape.bits(15, 5); // MoveBits
shape.signed(0, 15);
shape.signed(0, 15);
shape.bits(1, 1); // FillStyle0 索引
shape.bits(1, 1); // FillStyle1 索引
shape.bits(1, 1); // LineStyle 索引

function straightEdge(bw, dx, dy) {
  bw.bit(1);
  bw.bit(1);
  bw.bits(15, 4);
  bw.bit(1);
  bw.signed(dx, 15);
  bw.signed(dy, 15);
}

straightEdge(shape, STAGE_W, 0);
straightEdge(shape, 0, STAGE_H);
straightEdge(shape, -STAGE_W, 0);
straightEdge(shape, 0, -STAGE_H);

shape.bits(0, 6); // EndShapeRecord
const shapeTag = tag(2, shape.flush());

/* ---------------- PlaceObject2 (type 26) ---------------- */
const placeBody = Buffer.alloc(6);
placeBody[0] = 0x06; // HasCharacter | HasMatrix
placeBody.writeUInt16LE(1, 1); // Depth
placeBody.writeUInt16LE(1, 3); // CharacterId
placeBody[5] = 0x00; // 单位矩阵
const placeTag = tag(26, placeBody);

/* ---------------- 帧 ---------------- */
const showFrame = tag(1, Buffer.alloc(0));
const end = tag(0, Buffer.alloc(0));

const body = Buffer.concat([
  rectBits(STAGE_W, STAGE_H),
  Buffer.from([0x00, 0x18, 0x01, 0x00]), // 24fps，1 帧
  bgTag,
  shapeTag,
  placeTag,
  showFrame,
  end
]);

const header = Buffer.alloc(8);
header.write('FWS', 0, 'ascii');
header[3] = 6;
header.writeUInt32LE(8 + body.length, 4);

const swf = Buffer.concat([header, body]);
const out = process.env.SWF_OUT || path.join(__dirname, '..', 'demo', 'hello.swf');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, swf);
console.log('written', out, swf.length, 'bytes');
