/**
 * Huffman tables from the AAC standard (ISO/IEC 14496-3). Each entry is a code in
 * hexadecimal followed by its length in bits as a letter, a = 1.
 */
export interface Table {
  codes: Uint32Array;
  lengths: Uint8Array;
}

function table(packed: string): Table {
  const entries = packed.split(' ');
  return {
    codes: Uint32Array.from(entries, (entry) => Number.parseInt(entry.slice(0, -1), 16)),
    lengths: Uint8Array.from(entries, (entry) => entry.charCodeAt(entry.length - 1) - 96),
  };
}

/** Indexed by the difference between neighbouring scale factors, plus 60. */
export const SCALE_TABLE = table(
  '3ffe8r 3ffe6r 3ffe7r 3ffe5r 7fff5s 7fff1s 7ffeds 7fff6s 7ffees 7ffefs 7fff0s 7fffcs 7fffds 7ffffs 7fffes 7fff7s 7fff8s 7fffbs 7fff9s 3ffe4r 7fffas 3ffe3r 1ffefq 1fff0q fff5p 1ffeeq fff2p fff3p fff4p fff1p 7ff6o 7ff7o 3ff9n 3ff5n 3ff7n 3ff3n 3ff6n 3ff2n 1ff7m 1ff5m ff9l ff7l ff6l 7f9k ff4l 7f8k 3f9j 3f7j 3f5j 1f8i 1f7i fah f8h f6h 79g 3af 38f 1ae bd 4c 0a ad cd 1be 39f 3bf 78g 7ag f7h f9h 1f6i 1f9i 3f4j 3f6j 3f8j 7f5k 7f4k 7f6k 7f7k ff5l ff8l 1ff4m 1ff6m 1ff8m 3ff8n 3ff4n fff0p 7ff4o fff6p 7ff5o 3ffe2r 7ffd9s 7ffdas 7ffdbs 7ffdcs 7ffdds 7ffdes 7ffd8s 7ffd2s 7ffd3s 7ffd4s 7ffd5s 7ffd6s 7fff2s 7ffdfs 7ffe7s 7ffe8s 7ffe9s 7ffeas 7ffebs 7ffe6s 7ffe0s 7ffe1s 7ffe2s 7ffe3s 7ffe4s 7ffe5s 7ffd7s 7ffecs 7fff4s 7fff3s',
);

/** Codebooks 1 to 11, for the spectrum. */
export const SPECTRUM_TABLES = [
  '7f8k 1f1i 7fdk 3f5j 68g 3f0j 7f7k 1eci 7f5k 3f1j 72g 3f4j 74g 11e 76g 1ebi 6cg 3f6j 7fck 1e1i 7f1k 1f0i 61g 1f6i 7f2k 1eai 7fbk 1f2i 69g 1edi 77g 17e 6fg 1e6i 64g 1e5i 67g 15e 62g 12e 0a 14e 65g 16e 6dg 1e9i 63g 1e4i 6bg 13e 71g 1e3i 70g 1f3i 7fek 1e7i 7f3k 1efi 60g 1eei 7f0k 1e2i 7fak 3f3j 6ag 1e8i 75g 10e 73g 1f4i 6eg 3f7j 7f6k 1e0i 7f9k 3f2j 66g 1f5i 7ffk 1f7i 7f4k',
  '1f3i 6fg 1fdi ebh 23f eah 1f7i e8h 1fai f2h 2df 70g 20f 6e 2bf 6eg 28f e9h 1f9i 66g f8h e7h 1bf f1h 1f4i 6bg 1f5i ech 2af 6cg 2cf ae 27f 67g 1af f5h 24f 8e 1ff 9e 0c 7e 1df be 30f efh 1cf 64g 1ef ce 29f f3h 2ff f0h 1fci 71g 1f2i f4h 21f e6h f7h 68g 1f8i eeh 22f 65g 31f 2d 26f edh 25f 6ag 1fbi 72g 1fei 69g 2ef f6h 1ffi 6dg 1f6i',
  '0a 9d efh bd 19e f0h 1ebi 1e6i 3f2j ad 35f 1efi 34f 37f 1e9i 1edi 1e7i 3f3j 1eei 3edj 1ffam 1eci 1f2i 7f9k 7f8k 3f8j ff8l 8d 38f 3f6j 36f 75g 3f1j 3ebj 3ecj ff4l 18e 76g 7f4k 39f 74g 3efj 1f3i 1f4i 7f6k 1e8i 3eaj 1ffcm f2h 1f1i ffbl 3f5j 7f3k ffcl eeh 3f7j 7ffeo 1f0i 7f5k 7ffdo 1ffbm 3ffan ffffp f1h 3f0j 3ffcn 1eai 3eej 3ffbn ff6l ffal 7ffco 7f2k ff5l fffep 3f4j 7f7k 7ffbo ff7l ff9l 7ffao',
  '7d 16e f6h 18e 8d efh 1efi f3h 7f8k 19e 17e edh 15e 1d e2h f0h 70g 3f0j 1eei f1h 7fak eeh e4h 3f2j 7f6k 3efj 7fdk 5d 14e f2h 9d 4d e5h f4h e8h 3f4j 6d 2d e7h 3d 0d 6bg e3h 69g 1f3i ebh e6h 3f6j 6eg 6ag 1f4i 3ecj 1f0i 3f9j f5h ech 7fbk eah 6fg 3f7j 7f9k 3f3j fffl e9h 6dg 3f8j 6cg 68g 1f5i 3eej 1f2i 7f4k 7f7k 3f1j ffel 3edj 1f1i 7f5k 7fek 3f5j 7fck',
  '1fffm ff7l 7f4k 7e8k 3f1j 7eek 7f9k ff8l 1ffdm ffdl 7f1k 3e8j 1e8i f0h 1eci 3eej 7f2k ffal ff4l 3efj 1f2i e8h 70g ech 1f0i 3eaj 7f3k 7ebk 1ebi eah 1ae 8d 19e eeh 1efi 7edk 3f0j f2h 73g bd 0a ad 71g f3h 7e9k 7efk 1eei efh 18e 9d 1be ebh 1e9i 7eck 7f6k 3ebj 1f3i edh 72g e9h 1f1i 3edj 7f7k ff6l 7f0k 3e9j 1edi f1h 1eai 3ecj 7f8k ff9l 1ffcm ffcl ff5l 7eak 3f3j 3f2j 7f5k ffbl 1ffem',
  '7fek 3fdj 1f1i 1ebi 1f4i 1eai 1f0i 3fcj 7fdk 3f6j 1e5i eah 6cg 71g 68g f0h 1e6i 3f7j 1f3i efh 32f 27f 28f 26f 31f ebh 1f7i 1e8i 6fg 2ef 8d 4d 6d 29f 6bg 1eei 1efi 72g 2df 2d 0d 3d 2ff 73g 1fai 1e7i 6eg 2bf 7d 1d 5d 2cf 6dg 1eci 1f9i eeh 30f 24f 2af 25f 33f ech 1f2i 3f8j 1e4i edh 6ag 70g 69g 74g f1h 3faj 7ffk 3f9j 1f6i 1edi 1f8i 1e9i 1f5i 3fbj 7fck',
  '0a 5c 37f 74g f2h 1ebi 3edj 7f7k 4c cd 35f 71g ech eeh 1eei 1f5i 36f 34f 72g eah f1h 1e9i 1f3i 3f5j 73g 70g ebh f0h 1f1i 1f0i 3ecj 3faj f3h edh 1e8i 1efi 3efj 3f1j 3f9j 7fbk 1edi efh 1eai 1f2i 3f3j 3f8j 7f9k 7fck 3eej 1eci 1f4i 3f4j 3f7j 7f8k ffdl ffel 7f6k 3f0j 3f2j 3f6j 7fak 7fdk ffcl fffl',
  'ee 5d 10e 30f 6fg f1h 1fai 3fej 3d 0c 4d 12e 2cf 6ag 75g f8h fe 2d 6d 14e 2ef 69g 72g f5h 2ff 11e 13e 2af 32f 6cg ech fah 71g 2bf 2df 31f 6dg 70g f2h 1f9i efh 68g 33f 6bg 6eg eeh f9h 3fcj 1f8i 74g 73g edh f0h f6h 1f6i 1fdi 3fdj f3h f4h f7h 1f7i 1fbi 1fci 3ffj',
  '0a 5c 37f e7h 1dei 3cej 3d9j 7c8k 7cdk fc8l fddl 1fe4m 1fecm 4c cd 35f 72g eah edh 1e2i 3d1j 3d3j 3e0j 7d8k fcfl fd5l 36f 34f 71g e8h ech 1e1i 3cfj 3ddj 3dbj 7d0k fc7l fd4l fe4l e6h 70g e9h 1ddi 1e3i 3d2j 3dcj 7cck 7cak 7dek fd8l feal 1fdbm 1dfi ebh 1dci 1e6i 3d5j 3dej 7cbk 7ddk 7dck fcdl fe2l fe7l 1fe1m 3d0j 1e0i 1e4i 3d6j 7c5k 7d1k 7dbk fd2l 7e0k fd9l febl 1fe3m 1fe9m 7c4k 1e5i 3d7j 7c6k 7cfk 7dak fcbl fdal fe3l fe9l 1fe6m 1ff3m 1ff7m 7d3k 3d8j 3e1j 7d4k 7d9k fd3l fdel 1fddm 1fd9m 1fe2m 1feam 1ff1m 1ff6m 7d2k 3d4j 3daj 7c7k 7d7k 7e2k fcel fdbl 1fd8m 1feem 3ff0n 1ff4m 3ff2n 7e1k 3dfj 7c9k 7d6k fcal fd0l fe5l fe6l 1febm 1fefm 3ff3n 3ff4n 3ff5n fe0l 7cek 7d5k fc6l fd1l fe1l 1fe0m 1fe8m 1ff0m 3ff1n 3ff8n 3ff6n 7ffco fe8l 7dfk fc9l fd7l fdcl 1fdcm 1fdfm 1fedm 1ff5m 3ff9n 3ffbn 7ffdo 7ffeo 1fe7m fccl fd6l fdfl 1fdem 1fdam 1fe5m 1ff2m 3ffan 3ff7n 3ffcn 3ffdn 7fffo',
  '22f 8e 1df 26f 5fg d3h 1cfi 3d0j 3d7j 3edj 7f0k 7f6k ffdl 7e 0d 1d 9e 20f 54g 60g d5h dch 1d4i 3cdj 3dej 7e7k 1cf 2d 6e ce 1ef 28f 5bg cdh d9h 1cei 1dci 3d9j 3f1j 25f be ae de 24f 57g 61g cch ddh 1cci 1dei 3d3j 3e7j 5dg 21f 1ff 23f 27f 59g 64g d8h dfh 1d2i 1e2i 3ddj 3eej d1h 55g 29f 56g 58g 62g ceh e0h e2h 1dai 3d4j 3e3j 7ebk 1c9i 5eg 5ag 5cg 63g cah dah 1c7i 1cai 1e0i 3dbj 3e8j 7eck 1e3i d2h cbh d0h d7h dbh 1c6i 1d5i 1d8i 3caj 3daj 7eak 7f1k 1e1i d4h cfh d6h deh e1h 1d0i 1d6i 3d1j 3d5j 3f2j 7eek 7fbk 3e9j 1cdi 1c8i 1cbi 1d1i 1d7i 1dfi 3cfj 3e0j 3efj 7e6k 7f8k ffal 3ebj 1ddi 1d3i 1d9i 1dbi 3d2j 3ccj 3dcj 3eaj 7edk 7f3k 7f9k ff9l 7f2k 3cej 1e4i 3cbj 3d8j 3d6j 3e2j 3e5j 7e8k 7f4k 7f5k 7f7k ffbl 7fak 3ecj 3dfj 3e1j 3e4j 3e6j 3f0j 7e9k 7efk ff8l ffel ffcl fffl',
  '0d 6e 19f 3dg 9ch c6h 1a7i 390j 3c2j 3dfj 7e6k 7f3k ffbl 7eck ffal ffel 38ej 5e 1d 8e 14f 37g 42g 92h afh 191i 1a5i 1b5i 39ej 3c0j 3a2j 3cdj 7d6k aeh 17f 7e 9e 18f 39g 40g 8eh a3h b8h 199i 1aci 1c1i 3b1j 396j 3bej 3caj 9dh 3cg 15f 16f 1af 3bg 44g 91h a5h beh 196i 1aei 1b9i 3a1j 391j 3a5j 3d5j 94h 9ah 36g 38g 3ag 41g 8ch 9bh b0h c3h 19ei 1abi 1bci 39fj 38fj 3a9j 3cfj 93h bfh 3eg 3fg 43g 45g 9eh a7h b9h 194i 1a2i 1bai 1c3i 3a6j 3a7j 3bbj 3d4j 9fh 1a0i 8fh 8dh 90h 98h a6h b6h c4h 19fi 1afi 1bfi 399j 3bfj 3b4j 3c9j 3e7j a8h 1b6i abh a4h aah b2h c2h c5h 198i 1a4i 1b8i 38cj 3a4j 3c4j 3c6j 3ddj 3e8j adh 3afj 192i bdh bch 18ei 197i 19ai 1a3i 1b1i 38dj 398j 3b7j 3d3j 3d1j 3dbj 7ddk b4h 3dej 1a9i 19bi 19ci 1a1i 1aai 1adi 1b3i 38bj 3b2j 3b8j 3cej 3e1j 3e0j 7d2k 7e5k b7h 7e3k 1bbi 1a8i 1a6i 1b0i 1b2i 1b7i 39bj 39aj 3baj 3b5j 3d6j 7d7k 3e4j 7d8k 7eak bah 7e8k 3a0j 1bdi 1b4i 38aj 1c4i 392j 3aaj 3b0j 3bcj 3d7j 7d4k 7dck 7dbk 7d5k 7f0k c1h 7fbk 3c8j 3a3j 395j 39dj 3acj 3aej 3c5j 3d8j 3e2j 3e6j 7e4k 7e7k 7e0k 7e9k 7f7k 190i 7f2k 393j 1bei 1c0i 394j 397j 3adj 3c3j 3c1j 3d2j 7dak 7d9k 7dfk 7ebk 7f4k 7fak 195i 7f8k 3bdj 39cj 3abj 3a8j 3b3j 3b9j 3d0j 3e3j 3e5j 7e2k 7dek 7edk 7f1k 7f9k 7fck 193i ffdl 3dcj 3b6j 3c7j 3ccj 3cbj 3d9j 3daj 7d3k 7e1k 7eek 7efk 7f5k 7f6k ffcl fffl 19di 1c2i b5h a1h 96h 97h 95h 99h a0h a2h ach a9h b1h b3h bbh c0h 18fi 4e',
].map(table);
