#!/usr/bin/env python3
"""Decode Clash of Clans LZMA1 table containers from the verified APK.

The 18.600.5 logic tables optionally begin with ``Sig:`` and a 64-byte
signature, followed by the normal five-byte LZMA1 properties block and a raw
LZMA1 stream.  This helper deliberately does not claim to verify the signature;
it preserves it separately when present and only decodes the payload.
"""

from __future__ import annotations

import argparse
import json
import lzma
import struct
from pathlib import Path


SIGNATURE_MARKER = b"Sig:"
SIGNATURE_LENGTH = 64


def decode_properties(properties: bytes) -> tuple[dict[str, int], bytes]:
    if len(properties) != 5:
        raise ValueError("LZMA1 properties block must be exactly five bytes")

    encoded = properties[0]
    if encoded >= 9 * 5 * 5:
        raise ValueError(f"invalid LZMA1 property byte: 0x{encoded:02x}")

    lc = encoded % 9
    remainder = encoded // 9
    lp = remainder % 5
    pb = remainder // 5
    dictionary_size = struct.unpack("<I", properties[1:])[0]
    filters = [
        {
            "id": lzma.FILTER_LZMA1,
            "dict_size": dictionary_size,
            "lc": lc,
            "lp": lp,
            "pb": pb,
        }
    ]
    return {
        "lc": lc,
        "lp": lp,
        "pb": pb,
        "dictionary_size": dictionary_size,
    }, filters


def decode_file(source: Path, output_dir: Path) -> dict[str, object]:
    container = source.read_bytes()
    payload_offset = 0
    signature = None

    if container.startswith(SIGNATURE_MARKER):
        signature_start = len(SIGNATURE_MARKER)
        signature_end = signature_start + SIGNATURE_LENGTH
        if len(container) < signature_end + 5:
            raise ValueError(f"truncated signed container: {source}")
        signature = container[signature_start:signature_end]
        payload_offset = signature_end

    if len(container) < payload_offset + 9:
        raise ValueError(f"truncated compression header: {source}")

    properties = container[payload_offset : payload_offset + 5]
    decoded_properties, filters = decode_properties(properties)
    declared_size = struct.unpack("<I", container[payload_offset + 5 : payload_offset + 9])[0]
    compressed = container[payload_offset + 9 :]
    # Supercell stores the decoded length explicitly and omits the normal LZMA
    # end-of-stream marker, so stop after that many output bytes.
    decompressor = lzma.LZMADecompressor(format=lzma.FORMAT_RAW, filters=filters)
    plaintext = decompressor.decompress(compressed, max_length=declared_size)
    if len(plaintext) != declared_size:
        raise ValueError(
            f"decoded size mismatch for {source}: declared {declared_size}, "
            f"got {len(plaintext)}"
        )

    relative_name = source.name + ".decoded"
    decoded_path = output_dir / relative_name
    decoded_path.parent.mkdir(parents=True, exist_ok=True)
    decoded_path.write_bytes(plaintext)

    result: dict[str, object] = {
        "source": str(source),
        "decoded": str(decoded_path),
        "container_size": len(container),
        "payload_offset": payload_offset,
        "compressed_size": len(compressed),
        "decoded_size": len(plaintext),
        "declared_decoded_size": declared_size,
        "lzma1": decoded_properties,
        "signature_present": signature is not None,
    }
    if signature is not None:
        result["signature_hex"] = signature.hex()
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("inputs", nargs="+", type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--manifest", type=Path)
    args = parser.parse_args()

    results = [decode_file(source, args.output_dir) for source in args.inputs]
    rendered = json.dumps(results, indent=2)
    if args.manifest:
        args.manifest.parent.mkdir(parents=True, exist_ok=True)
        args.manifest.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
