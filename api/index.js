// server/env.ts
import fs from "node:fs";
import path from "node:path";
var envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(envPath);
  } catch (err) {
    console.warn("[Craft Comfort Env] Failed to load .env:", err?.message || err);
  }
}

// server/index.ts
import http from "node:http";
import fs6 from "node:fs";
import path5 from "node:path";

// server/db.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { Worker } from "node:worker_threads";
import { DatabaseSync, backup } from "node:sqlite";

// server/postgresWorkerCode.ts
var POSTGRES_WORKER_CODE = `"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/postgres-array/index.js
var require_postgres_array = __commonJS({
  "node_modules/postgres-array/index.js"(exports2) {
    "use strict";
    exports2.parse = function(source, transform) {
      return new ArrayParser(source, transform).parse();
    };
    var ArrayParser = class _ArrayParser {
      constructor(source, transform) {
        this.source = source;
        this.transform = transform || identity;
        this.position = 0;
        this.entries = [];
        this.recorded = [];
        this.dimension = 0;
      }
      isEof() {
        return this.position >= this.source.length;
      }
      nextCharacter() {
        var character = this.source[this.position++];
        if (character === "\\\\") {
          return {
            value: this.source[this.position++],
            escaped: true
          };
        }
        return {
          value: character,
          escaped: false
        };
      }
      record(character) {
        this.recorded.push(character);
      }
      newEntry(includeEmpty) {
        var entry;
        if (this.recorded.length > 0 || includeEmpty) {
          entry = this.recorded.join("");
          if (entry === "NULL" && !includeEmpty) {
            entry = null;
          }
          if (entry !== null) entry = this.transform(entry);
          this.entries.push(entry);
          this.recorded = [];
        }
      }
      consumeDimensions() {
        if (this.source[0] === "[") {
          while (!this.isEof()) {
            var char = this.nextCharacter();
            if (char.value === "=") break;
          }
        }
      }
      parse(nested) {
        var character, parser, quote;
        this.consumeDimensions();
        while (!this.isEof()) {
          character = this.nextCharacter();
          if (character.value === "{" && !quote) {
            this.dimension++;
            if (this.dimension > 1) {
              parser = new _ArrayParser(this.source.substr(this.position - 1), this.transform);
              this.entries.push(parser.parse(true));
              this.position += parser.position - 2;
            }
          } else if (character.value === "}" && !quote) {
            this.dimension--;
            if (!this.dimension) {
              this.newEntry();
              if (nested) return this.entries;
            }
          } else if (character.value === '"' && !character.escaped) {
            if (quote) this.newEntry(true);
            quote = !quote;
          } else if (character.value === "," && !quote) {
            this.newEntry();
          } else {
            this.record(character.value);
          }
        }
        if (this.dimension !== 0) {
          throw new Error("array dimension not balanced");
        }
        return this.entries;
      }
    };
    function identity(value) {
      return value;
    }
  }
});

// node_modules/pg-types/lib/arrayParser.js
var require_arrayParser = __commonJS({
  "node_modules/pg-types/lib/arrayParser.js"(exports2, module2) {
    var array = require_postgres_array();
    module2.exports = {
      create: function(source, transform) {
        return {
          parse: function() {
            return array.parse(source, transform);
          }
        };
      }
    };
  }
});

// node_modules/postgres-date/index.js
var require_postgres_date = __commonJS({
  "node_modules/postgres-date/index.js"(exports2, module2) {
    "use strict";
    var DATE_TIME = /(\\d{1,})-(\\d{2})-(\\d{2}) (\\d{2}):(\\d{2}):(\\d{2})(\\.\\d{1,})?.*?( BC)?$/;
    var DATE = /^(\\d{1,})-(\\d{2})-(\\d{2})( BC)?$/;
    var TIME_ZONE = /([Z+-])(\\d{2})?:?(\\d{2})?:?(\\d{2})?/;
    var INFINITY = /^-?infinity$/;
    module2.exports = function parseDate(isoDate) {
      if (INFINITY.test(isoDate)) {
        return Number(isoDate.replace("i", "I"));
      }
      var matches = DATE_TIME.exec(isoDate);
      if (!matches) {
        return getDate(isoDate) || null;
      }
      var isBC = !!matches[8];
      var year = parseInt(matches[1], 10);
      if (isBC) {
        year = bcYearToNegativeYear(year);
      }
      var month = parseInt(matches[2], 10) - 1;
      var day = matches[3];
      var hour = parseInt(matches[4], 10);
      var minute = parseInt(matches[5], 10);
      var second = parseInt(matches[6], 10);
      var ms = matches[7];
      ms = ms ? 1e3 * parseFloat(ms) : 0;
      var date;
      var offset = timeZoneOffset(isoDate);
      if (offset != null) {
        date = new Date(Date.UTC(year, month, day, hour, minute, second, ms));
        if (is0To99(year)) {
          date.setUTCFullYear(year);
        }
        if (offset !== 0) {
          date.setTime(date.getTime() - offset);
        }
      } else {
        date = new Date(year, month, day, hour, minute, second, ms);
        if (is0To99(year)) {
          date.setFullYear(year);
        }
      }
      return date;
    };
    function getDate(isoDate) {
      var matches = DATE.exec(isoDate);
      if (!matches) {
        return;
      }
      var year = parseInt(matches[1], 10);
      var isBC = !!matches[4];
      if (isBC) {
        year = bcYearToNegativeYear(year);
      }
      var month = parseInt(matches[2], 10) - 1;
      var day = matches[3];
      var date = new Date(year, month, day);
      if (is0To99(year)) {
        date.setFullYear(year);
      }
      return date;
    }
    function timeZoneOffset(isoDate) {
      if (isoDate.endsWith("+00")) {
        return 0;
      }
      var zone = TIME_ZONE.exec(isoDate.split(" ")[1]);
      if (!zone) return;
      var type = zone[1];
      if (type === "Z") {
        return 0;
      }
      var sign = type === "-" ? -1 : 1;
      var offset = parseInt(zone[2], 10) * 3600 + parseInt(zone[3] || 0, 10) * 60 + parseInt(zone[4] || 0, 10);
      return offset * sign * 1e3;
    }
    function bcYearToNegativeYear(year) {
      return -(year - 1);
    }
    function is0To99(num) {
      return num >= 0 && num < 100;
    }
  }
});

// node_modules/xtend/mutable.js
var require_mutable = __commonJS({
  "node_modules/xtend/mutable.js"(exports2, module2) {
    module2.exports = extend;
    var hasOwnProperty = Object.prototype.hasOwnProperty;
    function extend(target) {
      for (var i = 1; i < arguments.length; i++) {
        var source = arguments[i];
        for (var key in source) {
          if (hasOwnProperty.call(source, key)) {
            target[key] = source[key];
          }
        }
      }
      return target;
    }
  }
});

// node_modules/postgres-interval/index.js
var require_postgres_interval = __commonJS({
  "node_modules/postgres-interval/index.js"(exports2, module2) {
    "use strict";
    var extend = require_mutable();
    module2.exports = PostgresInterval;
    function PostgresInterval(raw) {
      if (!(this instanceof PostgresInterval)) {
        return new PostgresInterval(raw);
      }
      extend(this, parse(raw));
    }
    var properties = ["seconds", "minutes", "hours", "days", "months", "years"];
    PostgresInterval.prototype.toPostgres = function() {
      var filtered = properties.filter(this.hasOwnProperty, this);
      if (this.milliseconds && filtered.indexOf("seconds") < 0) {
        filtered.push("seconds");
      }
      if (filtered.length === 0) return "0";
      return filtered.map(function(property) {
        var value = this[property] || 0;
        if (property === "seconds" && this.milliseconds) {
          value = (value + this.milliseconds / 1e3).toFixed(6).replace(/\\.?0+$/, "");
        }
        return value + " " + property;
      }, this).join(" ");
    };
    var propertiesISOEquivalent = {
      years: "Y",
      months: "M",
      days: "D",
      hours: "H",
      minutes: "M",
      seconds: "S"
    };
    var dateProperties = ["years", "months", "days"];
    var timeProperties = ["hours", "minutes", "seconds"];
    PostgresInterval.prototype.toISOString = PostgresInterval.prototype.toISO = function() {
      var datePart = dateProperties.map(buildProperty, this).join("");
      var timePart = timeProperties.map(buildProperty, this).join("");
      return "P" + datePart + "T" + timePart;
      function buildProperty(property) {
        var value = this[property] || 0;
        if (property === "seconds" && this.milliseconds) {
          value = (value + this.milliseconds / 1e3).toFixed(6).replace(/0+$/, "");
        }
        return value + propertiesISOEquivalent[property];
      }
    };
    var NUMBER = "([+-]?\\\\d+)";
    var YEAR = NUMBER + "\\\\s+years?";
    var MONTH = NUMBER + "\\\\s+mons?";
    var DAY = NUMBER + "\\\\s+days?";
    var TIME = "([+-])?([\\\\d]*):(\\\\d\\\\d):(\\\\d\\\\d)\\\\.?(\\\\d{1,6})?";
    var INTERVAL = new RegExp([YEAR, MONTH, DAY, TIME].map(function(regexString) {
      return "(" + regexString + ")?";
    }).join("\\\\s*"));
    var positions = {
      years: 2,
      months: 4,
      days: 6,
      hours: 9,
      minutes: 10,
      seconds: 11,
      milliseconds: 12
    };
    var negatives = ["hours", "minutes", "seconds", "milliseconds"];
    function parseMilliseconds(fraction) {
      var microseconds = fraction + "000000".slice(fraction.length);
      return parseInt(microseconds, 10) / 1e3;
    }
    function parse(interval) {
      if (!interval) return {};
      var matches = INTERVAL.exec(interval);
      var isNegative = matches[8] === "-";
      return Object.keys(positions).reduce(function(parsed, property) {
        var position = positions[property];
        var value = matches[position];
        if (!value) return parsed;
        value = property === "milliseconds" ? parseMilliseconds(value) : parseInt(value, 10);
        if (!value) return parsed;
        if (isNegative && ~negatives.indexOf(property)) {
          value *= -1;
        }
        parsed[property] = value;
        return parsed;
      }, {});
    }
  }
});

// node_modules/postgres-bytea/index.js
var require_postgres_bytea = __commonJS({
  "node_modules/postgres-bytea/index.js"(exports2, module2) {
    "use strict";
    var bufferFrom = Buffer.from || Buffer;
    module2.exports = function parseBytea(input) {
      if (/^\\\\x/.test(input)) {
        return bufferFrom(input.substr(2), "hex");
      }
      var output = "";
      var i = 0;
      while (i < input.length) {
        if (input[i] !== "\\\\") {
          output += input[i];
          ++i;
        } else {
          if (/[0-7]{3}/.test(input.substr(i + 1, 3))) {
            output += String.fromCharCode(parseInt(input.substr(i + 1, 3), 8));
            i += 4;
          } else {
            var backslashes = 1;
            while (i + backslashes < input.length && input[i + backslashes] === "\\\\") {
              backslashes++;
            }
            for (var k = 0; k < Math.floor(backslashes / 2); ++k) {
              output += "\\\\";
            }
            i += Math.floor(backslashes / 2) * 2;
          }
        }
      }
      return bufferFrom(output, "binary");
    };
  }
});

// node_modules/pg-types/lib/textParsers.js
var require_textParsers = __commonJS({
  "node_modules/pg-types/lib/textParsers.js"(exports2, module2) {
    var array = require_postgres_array();
    var arrayParser = require_arrayParser();
    var parseDate = require_postgres_date();
    var parseInterval = require_postgres_interval();
    var parseByteA = require_postgres_bytea();
    function allowNull(fn) {
      return function nullAllowed(value) {
        if (value === null) return value;
        return fn(value);
      };
    }
    function parseBool(value) {
      if (value === null) return value;
      return value === "TRUE" || value === "t" || value === "true" || value === "y" || value === "yes" || value === "on" || value === "1";
    }
    function parseBoolArray(value) {
      if (!value) return null;
      return array.parse(value, parseBool);
    }
    function parseBaseTenInt(string) {
      return parseInt(string, 10);
    }
    function parseIntegerArray(value) {
      if (!value) return null;
      return array.parse(value, allowNull(parseBaseTenInt));
    }
    function parseBigIntegerArray(value) {
      if (!value) return null;
      return array.parse(value, allowNull(function(entry) {
        return parseBigInteger(entry).trim();
      }));
    }
    var parsePointArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parsePoint(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseFloatArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseFloat(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseStringArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value);
      return p.parse();
    };
    var parseDateArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseDate(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseIntervalArray = function(value) {
      if (!value) {
        return null;
      }
      var p = arrayParser.create(value, function(entry) {
        if (entry !== null) {
          entry = parseInterval(entry);
        }
        return entry;
      });
      return p.parse();
    };
    var parseByteAArray = function(value) {
      if (!value) {
        return null;
      }
      return array.parse(value, allowNull(parseByteA));
    };
    var parseInteger = function(value) {
      return parseInt(value, 10);
    };
    var parseBigInteger = function(value) {
      var valStr = String(value);
      if (/^\\d+$/.test(valStr)) {
        return valStr;
      }
      return value;
    };
    var parseJsonArray = function(value) {
      if (!value) {
        return null;
      }
      return array.parse(value, allowNull(JSON.parse));
    };
    var parsePoint = function(value) {
      if (value[0] !== "(") {
        return null;
      }
      value = value.substring(1, value.length - 1).split(",");
      return {
        x: parseFloat(value[0]),
        y: parseFloat(value[1])
      };
    };
    var parseCircle = function(value) {
      if (value[0] !== "<" && value[1] !== "(") {
        return null;
      }
      var point = "(";
      var radius = "";
      var pointParsed = false;
      for (var i = 2; i < value.length - 1; i++) {
        if (!pointParsed) {
          point += value[i];
        }
        if (value[i] === ")") {
          pointParsed = true;
          continue;
        } else if (!pointParsed) {
          continue;
        }
        if (value[i] === ",") {
          continue;
        }
        radius += value[i];
      }
      var result = parsePoint(point);
      result.radius = parseFloat(radius);
      return result;
    };
    var init = function(register) {
      register(20, parseBigInteger);
      register(21, parseInteger);
      register(23, parseInteger);
      register(26, parseInteger);
      register(700, parseFloat);
      register(701, parseFloat);
      register(16, parseBool);
      register(1082, parseDate);
      register(1114, parseDate);
      register(1184, parseDate);
      register(600, parsePoint);
      register(651, parseStringArray);
      register(718, parseCircle);
      register(1e3, parseBoolArray);
      register(1001, parseByteAArray);
      register(1005, parseIntegerArray);
      register(1007, parseIntegerArray);
      register(1028, parseIntegerArray);
      register(1016, parseBigIntegerArray);
      register(1017, parsePointArray);
      register(1021, parseFloatArray);
      register(1022, parseFloatArray);
      register(1231, parseFloatArray);
      register(1014, parseStringArray);
      register(1015, parseStringArray);
      register(1008, parseStringArray);
      register(1009, parseStringArray);
      register(1040, parseStringArray);
      register(1041, parseStringArray);
      register(1115, parseDateArray);
      register(1182, parseDateArray);
      register(1185, parseDateArray);
      register(1186, parseInterval);
      register(1187, parseIntervalArray);
      register(17, parseByteA);
      register(114, JSON.parse.bind(JSON));
      register(3802, JSON.parse.bind(JSON));
      register(199, parseJsonArray);
      register(3807, parseJsonArray);
      register(3907, parseStringArray);
      register(2951, parseStringArray);
      register(791, parseStringArray);
      register(1183, parseStringArray);
      register(1270, parseStringArray);
    };
    module2.exports = {
      init
    };
  }
});

// node_modules/pg-int8/index.js
var require_pg_int8 = __commonJS({
  "node_modules/pg-int8/index.js"(exports2, module2) {
    "use strict";
    var BASE = 1e6;
    function readInt8(buffer) {
      var high = buffer.readInt32BE(0);
      var low = buffer.readUInt32BE(4);
      var sign = "";
      if (high < 0) {
        high = ~high + (low === 0);
        low = ~low + 1 >>> 0;
        sign = "-";
      }
      var result = "";
      var carry;
      var t;
      var digits;
      var pad;
      var l;
      var i;
      {
        carry = high % BASE;
        high = high / BASE >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE >>> 0;
        digits = "" + (t - BASE * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE;
        high = high / BASE >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE >>> 0;
        digits = "" + (t - BASE * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE;
        high = high / BASE >>> 0;
        t = 4294967296 * carry + low;
        low = t / BASE >>> 0;
        digits = "" + (t - BASE * low);
        if (low === 0 && high === 0) {
          return sign + digits + result;
        }
        pad = "";
        l = 6 - digits.length;
        for (i = 0; i < l; i++) {
          pad += "0";
        }
        result = pad + digits + result;
      }
      {
        carry = high % BASE;
        t = 4294967296 * carry + low;
        digits = "" + t % BASE;
        return sign + digits + result;
      }
    }
    module2.exports = readInt8;
  }
});

// node_modules/pg-types/lib/binaryParsers.js
var require_binaryParsers = __commonJS({
  "node_modules/pg-types/lib/binaryParsers.js"(exports2, module2) {
    var parseInt64 = require_pg_int8();
    var parseBits = function(data, bits, offset, invert, callback) {
      offset = offset || 0;
      invert = invert || false;
      callback = callback || function(lastValue, newValue, bits2) {
        return lastValue * Math.pow(2, bits2) + newValue;
      };
      var offsetBytes = offset >> 3;
      var inv = function(value) {
        if (invert) {
          return ~value & 255;
        }
        return value;
      };
      var mask = 255;
      var firstBits = 8 - offset % 8;
      if (bits < firstBits) {
        mask = 255 << 8 - bits & 255;
        firstBits = bits;
      }
      if (offset) {
        mask = mask >> offset % 8;
      }
      var result = 0;
      if (offset % 8 + bits >= 8) {
        result = callback(0, inv(data[offsetBytes]) & mask, firstBits);
      }
      var bytes = bits + offset >> 3;
      for (var i = offsetBytes + 1; i < bytes; i++) {
        result = callback(result, inv(data[i]), 8);
      }
      var lastBits = (bits + offset) % 8;
      if (lastBits > 0) {
        result = callback(result, inv(data[bytes]) >> 8 - lastBits, lastBits);
      }
      return result;
    };
    var parseFloatFromBits = function(data, precisionBits, exponentBits) {
      var bias = Math.pow(2, exponentBits - 1) - 1;
      var sign = parseBits(data, 1);
      var exponent = parseBits(data, exponentBits, 1);
      if (exponent === 0) {
        return 0;
      }
      var precisionBitsCounter = 1;
      var parsePrecisionBits = function(lastValue, newValue, bits) {
        if (lastValue === 0) {
          lastValue = 1;
        }
        for (var i = 1; i <= bits; i++) {
          precisionBitsCounter /= 2;
          if ((newValue & 1 << bits - i) > 0) {
            lastValue += precisionBitsCounter;
          }
        }
        return lastValue;
      };
      var mantissa = parseBits(data, precisionBits, exponentBits + 1, false, parsePrecisionBits);
      if (exponent == Math.pow(2, exponentBits + 1) - 1) {
        if (mantissa === 0) {
          return sign === 0 ? Infinity : -Infinity;
        }
        return NaN;
      }
      return (sign === 0 ? 1 : -1) * Math.pow(2, exponent - bias) * mantissa;
    };
    var parseInt16 = function(value) {
      if (parseBits(value, 1) == 1) {
        return -1 * (parseBits(value, 15, 1, true) + 1);
      }
      return parseBits(value, 15, 1);
    };
    var parseInt32 = function(value) {
      if (parseBits(value, 1) == 1) {
        return -1 * (parseBits(value, 31, 1, true) + 1);
      }
      return parseBits(value, 31, 1);
    };
    var parseFloat32 = function(value) {
      return parseFloatFromBits(value, 23, 8);
    };
    var parseFloat64 = function(value) {
      return parseFloatFromBits(value, 52, 11);
    };
    var parseNumeric = function(value) {
      var sign = parseBits(value, 16, 32);
      if (sign == 49152) {
        return NaN;
      }
      var weight = Math.pow(1e4, parseBits(value, 16, 16));
      var result = 0;
      var digits = [];
      var ndigits = parseBits(value, 16);
      for (var i = 0; i < ndigits; i++) {
        result += parseBits(value, 16, 64 + 16 * i) * weight;
        weight /= 1e4;
      }
      var scale = Math.pow(10, parseBits(value, 16, 48));
      return (sign === 0 ? 1 : -1) * Math.round(result * scale) / scale;
    };
    var parseDate = function(isUTC, value) {
      var sign = parseBits(value, 1);
      var rawValue = parseBits(value, 63, 1);
      var result = new Date((sign === 0 ? 1 : -1) * rawValue / 1e3 + 9466848e5);
      if (!isUTC) {
        result.setTime(result.getTime() + result.getTimezoneOffset() * 6e4);
      }
      result.usec = rawValue % 1e3;
      result.getMicroSeconds = function() {
        return this.usec;
      };
      result.setMicroSeconds = function(value2) {
        this.usec = value2;
      };
      result.getUTCMicroSeconds = function() {
        return this.usec;
      };
      return result;
    };
    var parseArray = function(value) {
      var dim = parseBits(value, 32);
      var flags = parseBits(value, 32, 32);
      var elementType = parseBits(value, 32, 64);
      var offset = 96;
      var dims = [];
      for (var i = 0; i < dim; i++) {
        dims[i] = parseBits(value, 32, offset);
        offset += 32;
        offset += 32;
      }
      var parseElement = function(elementType2) {
        var length = parseBits(value, 32, offset);
        offset += 32;
        if (length == 4294967295) {
          return null;
        }
        var result;
        if (elementType2 == 23 || elementType2 == 20) {
          result = parseBits(value, length * 8, offset);
          offset += length * 8;
          return result;
        } else if (elementType2 == 25) {
          result = value.toString(this.encoding, offset >> 3, (offset += length << 3) >> 3);
          return result;
        } else {
          console.log("ERROR: ElementType not implemented: " + elementType2);
        }
      };
      var parse = function(dimension, elementType2) {
        var array = [];
        var i2;
        if (dimension.length > 1) {
          var count = dimension.shift();
          for (i2 = 0; i2 < count; i2++) {
            array[i2] = parse(dimension, elementType2);
          }
          dimension.unshift(count);
        } else {
          for (i2 = 0; i2 < dimension[0]; i2++) {
            array[i2] = parseElement(elementType2);
          }
        }
        return array;
      };
      return parse(dims, elementType);
    };
    var parseText = function(value) {
      return value.toString("utf8");
    };
    var parseBool = function(value) {
      if (value === null) return null;
      return parseBits(value, 8) > 0;
    };
    var init = function(register) {
      register(20, parseInt64);
      register(21, parseInt16);
      register(23, parseInt32);
      register(26, parseInt32);
      register(1700, parseNumeric);
      register(700, parseFloat32);
      register(701, parseFloat64);
      register(16, parseBool);
      register(1114, parseDate.bind(null, false));
      register(1184, parseDate.bind(null, true));
      register(1e3, parseArray);
      register(1007, parseArray);
      register(1016, parseArray);
      register(1008, parseArray);
      register(1009, parseArray);
      register(25, parseText);
    };
    module2.exports = {
      init
    };
  }
});

// node_modules/pg-types/lib/builtins.js
var require_builtins = __commonJS({
  "node_modules/pg-types/lib/builtins.js"(exports2, module2) {
    module2.exports = {
      BOOL: 16,
      BYTEA: 17,
      CHAR: 18,
      INT8: 20,
      INT2: 21,
      INT4: 23,
      REGPROC: 24,
      TEXT: 25,
      OID: 26,
      TID: 27,
      XID: 28,
      CID: 29,
      JSON: 114,
      XML: 142,
      PG_NODE_TREE: 194,
      SMGR: 210,
      PATH: 602,
      POLYGON: 604,
      CIDR: 650,
      FLOAT4: 700,
      FLOAT8: 701,
      ABSTIME: 702,
      RELTIME: 703,
      TINTERVAL: 704,
      CIRCLE: 718,
      MACADDR8: 774,
      MONEY: 790,
      MACADDR: 829,
      INET: 869,
      ACLITEM: 1033,
      BPCHAR: 1042,
      VARCHAR: 1043,
      DATE: 1082,
      TIME: 1083,
      TIMESTAMP: 1114,
      TIMESTAMPTZ: 1184,
      INTERVAL: 1186,
      TIMETZ: 1266,
      BIT: 1560,
      VARBIT: 1562,
      NUMERIC: 1700,
      REFCURSOR: 1790,
      REGPROCEDURE: 2202,
      REGOPER: 2203,
      REGOPERATOR: 2204,
      REGCLASS: 2205,
      REGTYPE: 2206,
      UUID: 2950,
      TXID_SNAPSHOT: 2970,
      PG_LSN: 3220,
      PG_NDISTINCT: 3361,
      PG_DEPENDENCIES: 3402,
      TSVECTOR: 3614,
      TSQUERY: 3615,
      GTSVECTOR: 3642,
      REGCONFIG: 3734,
      REGDICTIONARY: 3769,
      JSONB: 3802,
      REGNAMESPACE: 4089,
      REGROLE: 4096
    };
  }
});

// node_modules/pg-types/index.js
var require_pg_types = __commonJS({
  "node_modules/pg-types/index.js"(exports2) {
    var textParsers = require_textParsers();
    var binaryParsers = require_binaryParsers();
    var arrayParser = require_arrayParser();
    var builtinTypes = require_builtins();
    exports2.getTypeParser = getTypeParser;
    exports2.setTypeParser = setTypeParser;
    exports2.arrayParser = arrayParser;
    exports2.builtins = builtinTypes;
    var typeParsers = {
      text: {},
      binary: {}
    };
    function noParse(val) {
      return String(val);
    }
    function getTypeParser(oid, format) {
      format = format || "text";
      if (!typeParsers[format]) {
        return noParse;
      }
      return typeParsers[format][oid] || noParse;
    }
    function setTypeParser(oid, format, parseFn) {
      if (typeof format == "function") {
        parseFn = format;
        format = "text";
      }
      typeParsers[format][oid] = parseFn;
    }
    textParsers.init(function(oid, converter) {
      typeParsers.text[oid] = converter;
    });
    binaryParsers.init(function(oid, converter) {
      typeParsers.binary[oid] = converter;
    });
  }
});

// node_modules/pg/lib/defaults.js
var require_defaults = __commonJS({
  "node_modules/pg/lib/defaults.js"(exports2, module2) {
    "use strict";
    var user;
    try {
      user = process.platform === "win32" ? process.env.USERNAME : process.env.USER;
    } catch {
    }
    module2.exports = {
      // database host. defaults to localhost
      host: "localhost",
      // database user's name
      user,
      // name of database to connect
      database: void 0,
      // database user's password
      password: null,
      // a Postgres connection string to be used instead of setting individual connection items
      // NOTE:  Setting this value will cause it to override any other value (such as database or user) defined
      // in the defaults object.
      connectionString: void 0,
      // database port
      port: 5432,
      // number of rows to return at a time from a prepared statement's
      // portal. 0 will return all rows at once
      rows: 0,
      // binary result mode
      binary: false,
      // Connection pool options - see https://github.com/brianc/node-pg-pool
      // number of connections to use in connection pool
      // 0 will disable connection pooling
      max: 10,
      // max milliseconds a client can go unused before it is removed
      // from the pool and destroyed
      idleTimeoutMillis: 3e4,
      client_encoding: "",
      ssl: false,
      // SSL negotiation style: 'postgres' (traditional SSLRequest) or 'direct'
      sslnegotiation: void 0,
      application_name: void 0,
      fallback_application_name: void 0,
      options: void 0,
      parseInputDatesAsUTC: false,
      // max milliseconds any query using this connection will execute for before timing out in error.
      // false=unlimited
      statement_timeout: false,
      // Abort any statement that waits longer than the specified duration in milliseconds while attempting to acquire a lock.
      // false=unlimited
      lock_timeout: false,
      // Terminate any session with an open transaction that has been idle for longer than the specified duration in milliseconds
      // false=unlimited
      idle_in_transaction_session_timeout: false,
      // max milliseconds to wait for query to complete (client side)
      query_timeout: false,
      connect_timeout: 0,
      keepalives: 1,
      keepalives_idle: 0
    };
    var pgTypes = require_pg_types();
    var parseBigInteger = pgTypes.getTypeParser(20, "text");
    var parseBigIntegerArray = pgTypes.getTypeParser(1016, "text");
    module2.exports.__defineSetter__("parseInt8", function(val) {
      pgTypes.setTypeParser(20, "text", val ? pgTypes.getTypeParser(23, "text") : parseBigInteger);
      pgTypes.setTypeParser(1016, "text", val ? pgTypes.getTypeParser(1007, "text") : parseBigIntegerArray);
    });
  }
});

// node_modules/pg/lib/utils.js
var require_utils = __commonJS({
  "node_modules/pg/lib/utils.js"(exports2, module2) {
    "use strict";
    var defaults2 = require_defaults();
    var nodeUtils = require("util");
    var { isDate } = require("util/types");
    var invalidDateDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Sending an invalid date to Postgres is deprecated and will throw an error in the next major version of pg. Ensure any Date object passed as a query parameter is valid.",
      "PG_INVALID_DATE"
    );
    function escapeElement(elementRepresentation) {
      const escaped = elementRepresentation.replace(/\\\\/g, "\\\\\\\\").replace(/"/g, '\\\\"');
      return '"' + escaped + '"';
    }
    function arrayString(val) {
      let result = "{";
      for (let i = 0; i < val.length; i++) {
        if (i > 0) {
          result += ",";
        }
        let item = val[i];
        if (item == null) {
          result += "NULL";
        } else if (Array.isArray(item)) {
          result += arrayString(item);
        } else if (ArrayBuffer.isView(item)) {
          if (!(item instanceof Buffer)) {
            item = Buffer.from(item.buffer, item.byteOffset, item.byteLength);
          }
          result += "\\\\\\\\x" + item.toString("hex");
        } else {
          result += escapeElement(prepareValue(item));
        }
      }
      result += "}";
      return result;
    }
    var prepareValue = function(val, seen) {
      if (val == null) {
        return null;
      }
      if (typeof val === "object") {
        if (val instanceof Buffer) {
          return val;
        }
        if (ArrayBuffer.isView(val)) {
          return Buffer.from(val.buffer, val.byteOffset, val.byteLength);
        }
        if (isDate(val)) {
          if (isNaN(val.getTime())) {
            invalidDateDeprecationNotice();
          }
          if (defaults2.parseInputDatesAsUTC) {
            return dateToStringUTC(val);
          } else {
            return dateToString(val);
          }
        }
        if (Array.isArray(val)) {
          return arrayString(val);
        }
        return prepareObject(val, seen);
      }
      return val.toString();
    };
    function prepareObject(val, seen) {
      if (val && typeof val.toPostgres === "function") {
        seen = seen || [];
        if (seen.indexOf(val) !== -1) {
          throw new Error('circular reference detected while preparing "' + val + '" for query');
        }
        seen.push(val);
        return prepareValue(val.toPostgres(prepareValue), seen);
      }
      return JSON.stringify(val);
    }
    function dateToString(date) {
      let offset = -date.getTimezoneOffset();
      let year = date.getFullYear();
      const isBCYear = year < 1;
      if (isBCYear) year = Math.abs(year) + 1;
      let ret = String(year).padStart(4, "0") + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0") + "T" + String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0") + ":" + String(date.getSeconds()).padStart(2, "0") + "." + String(date.getMilliseconds()).padStart(3, "0");
      if (offset < 0) {
        ret += "-";
        offset *= -1;
      } else {
        ret += "+";
      }
      ret += String(Math.floor(offset / 60)).padStart(2, "0") + ":" + String(offset % 60).padStart(2, "0");
      if (isBCYear) ret += " BC";
      return ret;
    }
    function dateToStringUTC(date) {
      let year = date.getUTCFullYear();
      const isBCYear = year < 1;
      if (isBCYear) year = Math.abs(year) + 1;
      let ret = String(year).padStart(4, "0") + "-" + String(date.getUTCMonth() + 1).padStart(2, "0") + "-" + String(date.getUTCDate()).padStart(2, "0") + "T" + String(date.getUTCHours()).padStart(2, "0") + ":" + String(date.getUTCMinutes()).padStart(2, "0") + ":" + String(date.getUTCSeconds()).padStart(2, "0") + "." + String(date.getUTCMilliseconds()).padStart(3, "0");
      ret += "+00:00";
      if (isBCYear) ret += " BC";
      return ret;
    }
    function normalizeQueryConfig(config, values, callback) {
      config = typeof config === "string" ? { text: config } : cloneQueryConfig(config);
      if (values) {
        if (typeof values === "function") {
          config.callback = values;
        } else {
          config.values = values;
        }
      }
      if (callback) {
        config.callback = callback;
      }
      return config;
    }
    function cloneQueryConfig(config) {
      if (config == null) {
        return config;
      }
      return Object.defineProperties(Object.create(Object.getPrototypeOf(config)), Object.getOwnPropertyDescriptors(config));
    }
    var escapeIdentifier2 = function(str) {
      return '"' + str.replace(/"/g, '""') + '"';
    };
    var escapeLiteral2 = function(str) {
      let hasBackslash = false;
      let escaped = "'";
      if (str == null) {
        return "''";
      }
      if (typeof str !== "string") {
        return "''";
      }
      for (let i = 0; i < str.length; i++) {
        const c = str[i];
        if (c === "'") {
          escaped += c + c;
        } else if (c === "\\\\") {
          escaped += c + c;
          hasBackslash = true;
        } else {
          escaped += c;
        }
      }
      escaped += "'";
      if (hasBackslash === true) {
        escaped = " E" + escaped;
      }
      return escaped;
    };
    module2.exports = {
      prepareValue: function prepareValueWrapper(value) {
        return prepareValue(value);
      },
      normalizeQueryConfig,
      escapeIdentifier: escapeIdentifier2,
      escapeLiteral: escapeLiteral2
    };
  }
});

// node_modules/pg/lib/crypto/utils.js
var require_utils2 = __commonJS({
  "node_modules/pg/lib/crypto/utils.js"(exports2, module2) {
    var nodeCrypto = require("crypto");
    module2.exports = {
      postgresMd5PasswordHash,
      randomBytes,
      deriveKey,
      sha256,
      hashByName,
      hmacSha256,
      md5
    };
    var webCrypto = nodeCrypto.webcrypto || globalThis.crypto;
    var subtleCrypto = webCrypto.subtle;
    var textEncoder = new TextEncoder();
    function randomBytes(length) {
      return webCrypto.getRandomValues(Buffer.alloc(length));
    }
    async function md5(string) {
      try {
        return nodeCrypto.createHash("md5").update(string, "utf-8").digest("hex");
      } catch (e) {
        const data = typeof string === "string" ? textEncoder.encode(string) : string;
        const hash = await subtleCrypto.digest("MD5", data);
        return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    }
    async function postgresMd5PasswordHash(user, password, salt) {
      const inner = await md5(password + user);
      const outer = await md5(Buffer.concat([Buffer.from(inner), salt]));
      return "md5" + outer;
    }
    async function sha256(text) {
      return await subtleCrypto.digest("SHA-256", text);
    }
    async function hashByName(hashName, text) {
      return await subtleCrypto.digest(hashName, text);
    }
    async function hmacSha256(keyBuffer, msg) {
      const key = await subtleCrypto.importKey("raw", keyBuffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      return await subtleCrypto.sign("HMAC", key, textEncoder.encode(msg));
    }
    async function deriveKey(password, salt, iterations) {
      const key = await subtleCrypto.importKey("raw", textEncoder.encode(password), "PBKDF2", false, ["deriveBits"]);
      const params = { name: "PBKDF2", hash: "SHA-256", salt, iterations };
      return await subtleCrypto.deriveBits(params, key, 32 * 8, ["deriveBits"]);
    }
  }
});

// node_modules/pg/lib/crypto/cert-signatures.js
var require_cert_signatures = __commonJS({
  "node_modules/pg/lib/crypto/cert-signatures.js"(exports2, module2) {
    function x509Error(msg, cert) {
      return new Error("SASL channel binding: " + msg + " when parsing public certificate " + cert.toString("base64"));
    }
    function readASN1Length(data, index) {
      let length = data[index++];
      if (length < 128) return { length, index };
      const lengthBytes = length & 127;
      if (lengthBytes > 4) throw x509Error("bad length", data);
      length = 0;
      for (let i = 0; i < lengthBytes; i++) {
        length = length << 8 | data[index++];
      }
      return { length, index };
    }
    function readASN1OID(data, index) {
      if (data[index++] !== 6) throw x509Error("non-OID data", data);
      const { length: OIDLength, index: indexAfterOIDLength } = readASN1Length(data, index);
      index = indexAfterOIDLength;
      const lastIndex = index + OIDLength;
      const byte1 = data[index++];
      let oid = (byte1 / 40 >> 0) + "." + byte1 % 40;
      while (index < lastIndex) {
        let value = 0;
        while (index < lastIndex) {
          const nextByte = data[index++];
          value = value << 7 | nextByte & 127;
          if (nextByte < 128) break;
        }
        oid += "." + value;
      }
      return { oid, index };
    }
    function expectASN1Seq(data, index) {
      if (data[index++] !== 48) throw x509Error("non-sequence data", data);
      return readASN1Length(data, index);
    }
    function signatureAlgorithmHashFromCertificate(data, index) {
      if (index === void 0) index = 0;
      index = expectASN1Seq(data, index).index;
      const { length: certInfoLength, index: indexAfterCertInfoLength } = expectASN1Seq(data, index);
      index = indexAfterCertInfoLength + certInfoLength;
      index = expectASN1Seq(data, index).index;
      const { oid, index: indexAfterOID } = readASN1OID(data, index);
      switch (oid) {
        // RSA
        case "1.2.840.113549.1.1.4":
          return "MD5";
        case "1.2.840.113549.1.1.5":
          return "SHA-1";
        case "1.2.840.113549.1.1.11":
          return "SHA-256";
        case "1.2.840.113549.1.1.12":
          return "SHA-384";
        case "1.2.840.113549.1.1.13":
          return "SHA-512";
        case "1.2.840.113549.1.1.14":
          return "SHA-224";
        case "1.2.840.113549.1.1.15":
          return "SHA512-224";
        case "1.2.840.113549.1.1.16":
          return "SHA512-256";
        // ECDSA
        case "1.2.840.10045.4.1":
          return "SHA-1";
        case "1.2.840.10045.4.3.1":
          return "SHA-224";
        case "1.2.840.10045.4.3.2":
          return "SHA-256";
        case "1.2.840.10045.4.3.3":
          return "SHA-384";
        case "1.2.840.10045.4.3.4":
          return "SHA-512";
        // RSASSA-PSS: hash is indicated separately
        case "1.2.840.113549.1.1.10": {
          index = indexAfterOID;
          index = expectASN1Seq(data, index).index;
          if (data[index++] !== 160) throw x509Error("non-tag data", data);
          index = readASN1Length(data, index).index;
          index = expectASN1Seq(data, index).index;
          const { oid: hashOID } = readASN1OID(data, index);
          switch (hashOID) {
            // standalone hash OIDs
            case "1.2.840.113549.2.5":
              return "MD5";
            case "1.3.14.3.2.26":
              return "SHA-1";
            case "2.16.840.1.101.3.4.2.1":
              return "SHA-256";
            case "2.16.840.1.101.3.4.2.2":
              return "SHA-384";
            case "2.16.840.1.101.3.4.2.3":
              return "SHA-512";
          }
          throw x509Error("unknown hash OID " + hashOID, data);
        }
        // Ed25519 -- see https://github.com/openssl/openssl/issues/15477
        case "1.3.101.110":
        case "1.3.101.112":
          return "SHA-512";
        // Ed448 -- still not in pg 17.2 (if supported, digest would be SHAKE256 x 64 bytes)
        case "1.3.101.111":
        case "1.3.101.113":
          throw x509Error("Ed448 certificate channel binding is not currently supported by Postgres");
      }
      throw x509Error("unknown OID " + oid, data);
    }
    module2.exports = { signatureAlgorithmHashFromCertificate };
  }
});

// node_modules/pg/lib/crypto/sasl.js
var require_sasl = __commonJS({
  "node_modules/pg/lib/crypto/sasl.js"(exports2, module2) {
    "use strict";
    var crypto = require_utils2();
    var { signatureAlgorithmHashFromCertificate } = require_cert_signatures();
    function saslprep(password) {
      const nonAsciiSpace = /[\\u00A0\\u1680\\u2000-\\u200B\\u202F\\u205F\\u3000]/g;
      const mappedToNothing = /[\\u00AD\\u034F\\u1806\\u180B\\u180C\\u180D\\u200C\\u200D\\u2060\\uFE00-\\uFE0F\\uFEFF]/g;
      return password.replace(nonAsciiSpace, " ").replace(mappedToNothing, "").normalize("NFKC");
    }
    var DEFAULT_MAX_SCRAM_ITERATIONS = 1e5;
    function startSession(mechanisms, stream, scramMaxIterations = DEFAULT_MAX_SCRAM_ITERATIONS) {
      const candidates = ["SCRAM-SHA-256"];
      if (stream) candidates.unshift("SCRAM-SHA-256-PLUS");
      const mechanism = candidates.find((candidate) => mechanisms.includes(candidate));
      if (!mechanism) {
        throw new Error("SASL: Only mechanism(s) " + candidates.join(" and ") + " are supported");
      }
      if (mechanism === "SCRAM-SHA-256-PLUS" && typeof stream.getPeerCertificate !== "function") {
        throw new Error("SASL: Mechanism SCRAM-SHA-256-PLUS requires a certificate");
      }
      const clientNonce = crypto.randomBytes(18).toString("base64");
      const gs2Header = mechanism === "SCRAM-SHA-256-PLUS" ? "p=tls-server-end-point" : stream ? "y" : "n";
      return {
        mechanism,
        clientNonce,
        response: gs2Header + ",,n=*,r=" + clientNonce,
        message: "SASLInitialResponse",
        scramMaxIterations
      };
    }
    async function continueSession(session, password, serverData, stream) {
      if (session.message !== "SASLInitialResponse") {
        throw new Error("SASL: Last message was not SASLInitialResponse");
      }
      if (typeof password !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string");
      }
      if (password === "") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a non-empty string");
      }
      if (typeof serverData !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: serverData must be a string");
      }
      const sv = parseServerFirstMessage(serverData);
      if (!sv.nonce.startsWith(session.clientNonce)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: server nonce does not start with client nonce");
      } else if (sv.nonce.length === session.clientNonce.length) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: server nonce is too short");
      }
      const scramMaxIterations = typeof session.scramMaxIterations === "number" ? session.scramMaxIterations : DEFAULT_MAX_SCRAM_ITERATIONS;
      if (scramMaxIterations !== 0 && sv.iteration > scramMaxIterations) {
        throw new Error(
          "SASL: SCRAM-SERVER-FIRST-MESSAGE: iteration count " + sv.iteration + " exceeds scramMaxIterations of " + scramMaxIterations
        );
      }
      const clientFirstMessageBare = "n=*,r=" + session.clientNonce;
      const serverFirstMessage = "r=" + sv.nonce + ",s=" + sv.salt + ",i=" + sv.iteration;
      let channelBinding = stream ? "eSws" : "biws";
      if (session.mechanism === "SCRAM-SHA-256-PLUS") {
        const peerCert = stream.getPeerCertificate().raw;
        let hashName = signatureAlgorithmHashFromCertificate(peerCert);
        if (hashName === "MD5" || hashName === "SHA-1") hashName = "SHA-256";
        const certHash = await crypto.hashByName(hashName, peerCert);
        const bindingData = Buffer.concat([Buffer.from("p=tls-server-end-point,,"), Buffer.from(certHash)]);
        channelBinding = bindingData.toString("base64");
      }
      const clientFinalMessageWithoutProof = "c=" + channelBinding + ",r=" + sv.nonce;
      const authMessage = clientFirstMessageBare + "," + serverFirstMessage + "," + clientFinalMessageWithoutProof;
      const saltBytes = Buffer.from(sv.salt, "base64");
      const saltedPassword = await crypto.deriveKey(saslprep(password), saltBytes, sv.iteration);
      const clientKey = await crypto.hmacSha256(saltedPassword, "Client Key");
      const storedKey = await crypto.sha256(clientKey);
      const clientSignature = await crypto.hmacSha256(storedKey, authMessage);
      const clientProof = xorBuffers(Buffer.from(clientKey), Buffer.from(clientSignature)).toString("base64");
      const serverKey = await crypto.hmacSha256(saltedPassword, "Server Key");
      const serverSignatureBytes = await crypto.hmacSha256(serverKey, authMessage);
      session.message = "SASLResponse";
      session.serverSignature = Buffer.from(serverSignatureBytes).toString("base64");
      session.response = clientFinalMessageWithoutProof + ",p=" + clientProof;
    }
    function finalizeSession(session, serverData) {
      if (session.message !== "SASLResponse") {
        throw new Error("SASL: Last message was not SASLResponse");
      }
      if (typeof serverData !== "string") {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: serverData must be a string");
      }
      const { serverSignature } = parseServerFinalMessage(serverData);
      if (serverSignature !== session.serverSignature) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature does not match");
      }
    }
    function isPrintableChars(text) {
      if (typeof text !== "string") {
        throw new TypeError("SASL: text must be a string");
      }
      return text.split("").map((_, i) => text.charCodeAt(i)).every((c) => c >= 33 && c <= 43 || c >= 45 && c <= 126);
    }
    function isBase64(text) {
      return /^(?:[a-zA-Z0-9+/]{4})*(?:[a-zA-Z0-9+/]{2}==|[a-zA-Z0-9+/]{3}=)?$/.test(text);
    }
    function parseAttributePairs(text) {
      if (typeof text !== "string") {
        throw new TypeError("SASL: attribute pairs text must be a string");
      }
      return new Map(
        text.split(",").map((attrValue) => {
          if (!/^.=/.test(attrValue)) {
            throw new Error("SASL: Invalid attribute pair entry");
          }
          const name = attrValue[0];
          const value = attrValue.substring(2);
          return [name, value];
        })
      );
    }
    function parseServerFirstMessage(data) {
      const attrPairs = parseAttributePairs(data);
      const nonce = attrPairs.get("r");
      if (!nonce) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: nonce missing");
      } else if (!isPrintableChars(nonce)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: nonce must only contain printable characters");
      }
      const salt = attrPairs.get("s");
      if (!salt) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: salt missing");
      } else if (!isBase64(salt)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: salt must be base64");
      }
      const iterationText = attrPairs.get("i");
      if (!iterationText) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: iteration missing");
      } else if (!/^[1-9][0-9]*$/.test(iterationText)) {
        throw new Error("SASL: SCRAM-SERVER-FIRST-MESSAGE: invalid iteration count");
      }
      const iteration = parseInt(iterationText, 10);
      return {
        nonce,
        salt,
        iteration
      };
    }
    function parseServerFinalMessage(serverData) {
      const attrPairs = parseAttributePairs(serverData);
      const error = attrPairs.get("e");
      const serverSignature = attrPairs.get("v");
      if (error) {
        throw new Error(\`SASL: SCRAM-SERVER-FINAL-MESSAGE: server returned error: "\${error}"\`);
      }
      if (!serverSignature) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature is missing");
      } else if (!isBase64(serverSignature)) {
        throw new Error("SASL: SCRAM-SERVER-FINAL-MESSAGE: server signature must be base64");
      }
      return {
        serverSignature
      };
    }
    function xorBuffers(a, b) {
      if (!Buffer.isBuffer(a)) {
        throw new TypeError("first argument must be a Buffer");
      }
      if (!Buffer.isBuffer(b)) {
        throw new TypeError("second argument must be a Buffer");
      }
      if (a.length !== b.length) {
        throw new Error("Buffer lengths must match");
      }
      if (a.length === 0) {
        throw new Error("Buffers cannot be empty");
      }
      return Buffer.from(a.map((_, i) => a[i] ^ b[i]));
    }
    module2.exports = {
      startSession,
      continueSession,
      finalizeSession,
      DEFAULT_MAX_SCRAM_ITERATIONS
    };
  }
});

// node_modules/pg/lib/type-overrides.js
var require_type_overrides = __commonJS({
  "node_modules/pg/lib/type-overrides.js"(exports2, module2) {
    "use strict";
    var types2 = require_pg_types();
    function TypeOverrides2(userTypes) {
      this._types = userTypes || types2;
      this.text = {};
      this.binary = {};
    }
    TypeOverrides2.prototype.getOverrides = function(format) {
      switch (format) {
        case "text":
          return this.text;
        case "binary":
          return this.binary;
        default:
          return {};
      }
    };
    TypeOverrides2.prototype.setTypeParser = function(oid, format, parseFn) {
      if (typeof format === "function") {
        parseFn = format;
        format = "text";
      }
      this.getOverrides(format)[oid] = parseFn;
    };
    TypeOverrides2.prototype.getTypeParser = function(oid, format) {
      format = format || "text";
      return this.getOverrides(format)[oid] || this._types.getTypeParser(oid, format);
    };
    module2.exports = TypeOverrides2;
  }
});

// node_modules/pg-connection-string/index.js
var require_pg_connection_string = __commonJS({
  "node_modules/pg-connection-string/index.js"(exports2, module2) {
    "use strict";
    function parse(str, options = {}) {
      if (str.charAt(0) === "/") {
        const config2 = str.split(" ");
        return { host: config2[0], database: config2[1] };
      }
      const config = /* @__PURE__ */ Object.create(null);
      let result;
      let dummyHost = false;
      if (/ |%[^a-f0-9]|%[a-f0-9][^a-f0-9]/i.test(str)) {
        str = encodeURI(str).replace(/%25(\\d\\d)/g, "%$1");
      }
      try {
        try {
          result = new URL(str, "postgres://base");
        } catch (e) {
          result = new URL(str.replace("@/", "@___DUMMY___/"), "postgres://base");
          dummyHost = true;
        }
      } catch (err) {
        err.input && (err.input = "*****REDACTED*****");
        throw err;
      }
      for (const entry of result.searchParams.entries()) {
        config[entry[0]] = entry[1];
      }
      config.user = config.user || decodeURIComponent(result.username);
      config.password = config.password || decodeURIComponent(result.password);
      if (result.protocol == "socket:") {
        config.host = decodeURI(result.pathname);
        config.database = result.searchParams.get("db");
        config.client_encoding = result.searchParams.get("encoding");
        return config;
      }
      const hostname = (dummyHost ? "" : result.hostname).replace(/^\\[(.+)\\]$/, "$1");
      if (!config.host) {
        config.host = decodeURIComponent(hostname);
      } else if (hostname && /^%2f/i.test(hostname)) {
        result.pathname = hostname + result.pathname;
      }
      if (!config.port) {
        config.port = result.port;
      }
      const pathname = result.pathname.slice(1) || null;
      config.database = pathname ? decodeURI(pathname) : null;
      if (config.ssl === "true" || config.ssl === "1") {
        config.ssl = true;
      }
      if (config.ssl === "0") {
        config.ssl = false;
      }
      if (config.sslcert || config.sslkey || config.sslrootcert || config.sslmode) {
        config.ssl = {};
      }
      if (config.sslnegotiation === "direct" && config.ssl === void 0) {
        config.ssl = true;
      }
      const fs = config.sslcert || config.sslkey || config.sslrootcert ? require("fs") : null;
      if (config.sslcert) {
        config.ssl.cert = fs.readFileSync(config.sslcert).toString();
      }
      if (config.sslkey) {
        config.ssl.key = fs.readFileSync(config.sslkey).toString();
      }
      if (config.sslrootcert) {
        config.ssl.ca = fs.readFileSync(config.sslrootcert).toString();
      }
      if (options.useLibpqCompat && config.uselibpqcompat) {
        throw new Error("Both useLibpqCompat and uselibpqcompat are set. Please use only one of them.");
      }
      if (config.uselibpqcompat === "true" || options.useLibpqCompat) {
        switch (config.sslmode) {
          case "disable": {
            config.ssl = false;
            break;
          }
          case "prefer": {
            config.ssl.rejectUnauthorized = false;
            break;
          }
          case "require": {
            if (config.sslrootcert) {
              config.ssl.checkServerIdentity = function() {
              };
            } else {
              config.ssl.rejectUnauthorized = false;
            }
            break;
          }
          case "verify-ca": {
            if (!config.ssl.ca) {
              throw new Error(
                "SECURITY WARNING: Using sslmode=verify-ca requires specifying a CA with sslrootcert. If a public CA is used, verify-ca allows connections to a server that somebody else may have registered with the CA, making you vulnerable to Man-in-the-Middle attacks. Either specify a custom CA certificate with sslrootcert parameter or use sslmode=verify-full for proper security."
              );
            }
            config.ssl.checkServerIdentity = function() {
            };
            break;
          }
          case "verify-full": {
            break;
          }
        }
      } else {
        switch (config.sslmode) {
          case "disable": {
            config.ssl = false;
            break;
          }
          case "prefer":
          case "require":
          case "verify-ca":
          case "verify-full": {
            if (config.sslmode !== "verify-full") {
              deprecatedSslModeWarning(config.sslmode);
            }
            break;
          }
          case "no-verify": {
            config.ssl.rejectUnauthorized = false;
            break;
          }
        }
      }
      return config;
    }
    function toConnectionOptions(sslConfig) {
      const connectionOptions = Object.entries(sslConfig).reduce((c, [key, value]) => {
        if (value !== void 0 && value !== null) {
          c[key] = value;
        }
        return c;
      }, /* @__PURE__ */ Object.create(null));
      return connectionOptions;
    }
    function toClientConfig(config) {
      const poolConfig = Object.entries(config).reduce((c, [key, value]) => {
        if (key === "ssl") {
          const sslConfig = value;
          if (typeof sslConfig === "boolean") {
            c[key] = sslConfig;
          }
          if (typeof sslConfig === "object") {
            c[key] = toConnectionOptions(sslConfig);
          }
        } else if (value !== void 0 && value !== null) {
          if (key === "port") {
            if (value !== "") {
              const v = parseInt(value, 10);
              if (isNaN(v)) {
                throw new Error(\`Invalid \${key}: \${value}\`);
              }
              c[key] = v;
            }
          } else {
            c[key] = value;
          }
        }
        return c;
      }, /* @__PURE__ */ Object.create(null));
      return poolConfig;
    }
    function parseIntoClientConfig(str) {
      return toClientConfig(parse(str));
    }
    function deprecatedSslModeWarning(sslmode) {
      if (!deprecatedSslModeWarning.warned && typeof process !== "undefined" && process.emitWarning) {
        deprecatedSslModeWarning.warned = true;
        process.emitWarning(\`SECURITY WARNING: The SSL modes 'prefer', 'require', and 'verify-ca' are treated as aliases for 'verify-full'.
In the next major version (pg-connection-string v3.0.0 and pg v9.0.0), these modes will adopt standard libpq semantics, which have weaker security guarantees.

To prepare for this change:
- If you want the current behavior, explicitly use 'sslmode=verify-full'
- If you want libpq compatibility now, use 'uselibpqcompat=true&sslmode=\${sslmode}'

See https://www.postgresql.org/docs/current/libpq-ssl.html for libpq SSL mode definitions.\`);
      }
    }
    module2.exports = parse;
    parse.parse = parse;
    parse.toClientConfig = toClientConfig;
    parse.parseIntoClientConfig = parseIntoClientConfig;
  }
});

// node_modules/pg/lib/connection-parameters.js
var require_connection_parameters = __commonJS({
  "node_modules/pg/lib/connection-parameters.js"(exports2, module2) {
    "use strict";
    var dns = require("dns");
    var defaults2 = require_defaults();
    var parse = require_pg_connection_string().parse;
    var val = function(key, config, envVar) {
      if (config[key]) {
        return config[key];
      }
      if (envVar === void 0) {
        envVar = process.env["PG" + key.toUpperCase()];
      } else if (envVar === false) {
      } else {
        envVar = process.env[envVar];
      }
      return envVar || defaults2[key];
    };
    var readSSLConfigFromEnvironment = function() {
      switch (process.env.PGSSLMODE) {
        case "disable":
          return false;
        case "prefer":
        case "require":
        case "verify-ca":
        case "verify-full":
          return true;
        case "no-verify":
          return { rejectUnauthorized: false };
      }
      return defaults2.ssl;
    };
    var quoteParamValue = function(value) {
      return "'" + ("" + value).replace(/\\\\/g, "\\\\\\\\").replace(/'/g, "\\\\'") + "'";
    };
    var add = function(params, config, paramName) {
      const value = config[paramName];
      if (value !== void 0 && value !== null) {
        params.push(paramName + "=" + quoteParamValue(value));
      }
    };
    var ConnectionParameters = class {
      constructor(config) {
        config = typeof config === "string" ? parse(config) : config || {};
        if (config.connectionString) {
          config = Object.assign({}, config, parse(config.connectionString));
        }
        this.user = val("user", config);
        this.database = val("database", config);
        if (this.database === void 0) {
          this.database = this.user;
        }
        this.port = parseInt(val("port", config), 10);
        this.host = val("host", config);
        Object.defineProperty(this, "password", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: val("password", config)
        });
        this.binary = val("binary", config);
        this.options = val("options", config);
        this.ssl = typeof config.ssl === "undefined" ? readSSLConfigFromEnvironment() : config.ssl;
        if (typeof this.ssl === "string") {
          if (this.ssl === "true") {
            this.ssl = true;
          }
        }
        if (this.ssl === "no-verify") {
          this.ssl = { rejectUnauthorized: false };
        }
        if (this.ssl && this.ssl.key) {
          Object.defineProperty(this.ssl, "key", {
            enumerable: false
          });
        }
        this.sslnegotiation = val("sslnegotiation", config, "PGSSLNEGOTIATION");
        if (this.sslnegotiation !== void 0 && this.sslnegotiation !== "postgres" && this.sslnegotiation !== "direct") {
          throw new Error(
            \`Invalid sslnegotiation value: "\${this.sslnegotiation}". Valid values are "postgres" and "direct".\`
          );
        }
        if (this.sslnegotiation === "direct" && !this.ssl) {
          throw new Error("sslnegotiation=direct requires SSL to be enabled");
        }
        this.client_encoding = val("client_encoding", config);
        this.replication = val("replication", config);
        this.isDomainSocket = !(this.host || "").indexOf("/");
        this.application_name = val("application_name", config, "PGAPPNAME");
        this.fallback_application_name = val("fallback_application_name", config, false);
        this.statement_timeout = val("statement_timeout", config, false);
        this.lock_timeout = val("lock_timeout", config, false);
        this.idle_in_transaction_session_timeout = val("idle_in_transaction_session_timeout", config, false);
        this.query_timeout = val("query_timeout", config, false);
        if (config.connectionTimeoutMillis === void 0) {
          this.connect_timeout = process.env.PGCONNECT_TIMEOUT || 0;
        } else {
          this.connect_timeout = Math.floor(config.connectionTimeoutMillis / 1e3);
        }
        if (config.keepAlive === false) {
          this.keepalives = 0;
        } else if (config.keepAlive === true) {
          this.keepalives = 1;
        }
        if (typeof config.keepAliveInitialDelayMillis === "number") {
          this.keepalives_idle = Math.floor(config.keepAliveInitialDelayMillis / 1e3);
        }
      }
      getLibpqConnectionString(cb) {
        const params = [];
        add(params, this, "user");
        add(params, this, "password");
        add(params, this, "port");
        add(params, this, "application_name");
        add(params, this, "fallback_application_name");
        add(params, this, "connect_timeout");
        add(params, this, "options");
        const ssl = typeof this.ssl === "object" ? this.ssl : this.ssl ? { sslmode: this.ssl } : {};
        add(params, ssl, "sslmode");
        add(params, ssl, "sslca");
        add(params, ssl, "sslkey");
        add(params, ssl, "sslcert");
        add(params, ssl, "sslrootcert");
        add(params, this, "sslnegotiation");
        if (this.database) {
          params.push("dbname=" + quoteParamValue(this.database));
        }
        if (this.replication) {
          params.push("replication=" + quoteParamValue(this.replication));
        }
        if (this.host) {
          params.push("host=" + quoteParamValue(this.host));
        }
        if (this.isDomainSocket) {
          return cb(null, params.join(" "));
        }
        if (this.client_encoding) {
          params.push("client_encoding=" + quoteParamValue(this.client_encoding));
        }
        dns.lookup(this.host, function(err, address) {
          if (err) return cb(err, null);
          params.push("hostaddr=" + quoteParamValue(address));
          return cb(null, params.join(" "));
        });
      }
    };
    module2.exports = ConnectionParameters;
  }
});

// node_modules/pg/lib/result.js
var require_result = __commonJS({
  "node_modules/pg/lib/result.js"(exports2, module2) {
    "use strict";
    var types2 = require_pg_types();
    var matchRegexp = /^([A-Za-z]+)(?: (\\d+))?(?: (\\d+))?/;
    var Result2 = class {
      constructor(rowMode, types3) {
        this.command = null;
        this.rowCount = null;
        this.oid = null;
        this.rows = [];
        this.fields = [];
        this._parsers = void 0;
        this._types = types3;
        this.RowCtor = null;
        this.rowAsArray = rowMode === "array";
        if (this.rowAsArray) {
          this.parseRow = this._parseRowAsArray;
        }
        this._prebuiltEmptyResultObject = null;
      }
      // adds a command complete message
      addCommandComplete(msg) {
        let match;
        if (msg.text) {
          match = matchRegexp.exec(msg.text);
        } else {
          match = matchRegexp.exec(msg.command);
        }
        if (match) {
          this.command = match[1];
          if (match[3]) {
            this.oid = parseInt(match[2], 10);
            this.rowCount = parseInt(match[3], 10);
          } else if (match[2]) {
            this.rowCount = parseInt(match[2], 10);
          }
        }
      }
      _parseRowAsArray(rowData) {
        const row = new Array(rowData.length);
        for (let i = 0, len = rowData.length; i < len; i++) {
          const rawValue = rowData[i];
          if (rawValue !== null) {
            row[i] = this._parsers[i](rawValue);
          } else {
            row[i] = null;
          }
        }
        return row;
      }
      parseRow(rowData) {
        const row = { ...this._prebuiltEmptyResultObject };
        for (let i = 0, len = rowData.length; i < len; i++) {
          const rawValue = rowData[i];
          const field = this.fields[i].name;
          if (rawValue !== null) {
            const v = this.fields[i].format === "binary" ? Buffer.from(rawValue) : rawValue;
            row[field] = this._parsers[i](v);
          } else {
            row[field] = null;
          }
        }
        return row;
      }
      addRow(row) {
        this.rows.push(row);
      }
      addFields(fieldDescriptions) {
        this.fields = fieldDescriptions;
        if (this.fields.length) {
          this._parsers = new Array(fieldDescriptions.length);
        }
        const row = /* @__PURE__ */ Object.create(null);
        for (let i = 0; i < fieldDescriptions.length; i++) {
          const desc = fieldDescriptions[i];
          row[desc.name] = null;
          if (this._types) {
            this._parsers[i] = this._types.getTypeParser(desc.dataTypeID, desc.format || "text");
          } else {
            this._parsers[i] = types2.getTypeParser(desc.dataTypeID, desc.format || "text");
          }
        }
        this._prebuiltEmptyResultObject = { ...row };
      }
    };
    module2.exports = Result2;
  }
});

// node_modules/pg/lib/query.js
var require_query = __commonJS({
  "node_modules/pg/lib/query.js"(exports2, module2) {
    "use strict";
    var { EventEmitter } = require("events");
    var Result2 = require_result();
    var utils = require_utils();
    var Query2 = class extends EventEmitter {
      constructor(config, values, callback) {
        super();
        config = utils.normalizeQueryConfig(config, values, callback);
        this.text = config.text;
        this.values = config.values;
        this.rows = config.rows;
        this.types = config.types;
        this.name = config.name;
        this.queryMode = config.queryMode;
        this.binary = config.binary;
        this.portal = config.portal || "";
        this.callback = config.callback;
        this._rowMode = config.rowMode;
        if (process.domain && config.callback) {
          this.callback = process.domain.bind(config.callback);
        }
        this._result = new Result2(this._rowMode, this.types);
        this._results = this._result;
        this._canceledDueToError = false;
      }
      requiresPreparation() {
        if (this.queryMode === "extended") {
          return true;
        }
        if (this.name) {
          return true;
        }
        if (this.rows) {
          return true;
        }
        if (!this.text) {
          return false;
        }
        if (!this.values) {
          return false;
        }
        return this.values.length > 0;
      }
      _checkForMultirow() {
        if (this._result.command) {
          if (!Array.isArray(this._results)) {
            this._results = [this._result];
          }
          this._result = new Result2(this._rowMode, this._result._types);
          this._results.push(this._result);
        }
      }
      // associates row metadata from the supplied
      // message with this query object
      // metadata used when parsing row results
      handleRowDescription(msg) {
        this._checkForMultirow();
        this._result.addFields(msg.fields);
        this._accumulateRows = this.callback || !this.listeners("row").length;
      }
      handleDataRow(msg) {
        let row;
        if (this._canceledDueToError) {
          return;
        }
        try {
          row = this._result.parseRow(msg.fields);
        } catch (err) {
          this._canceledDueToError = err;
          return;
        }
        this.emit("row", row, this._result);
        if (this._accumulateRows) {
          this._result.addRow(row);
        }
      }
      handleCommandComplete(msg, connection) {
        this._checkForMultirow();
        this._result.addCommandComplete(msg);
        if (this.rows) {
          connection.sync();
        }
      }
      // if a named prepared statement is created with empty query text
      // the backend will send an emptyQuery message but *not* a command complete message
      // since we pipeline sync immediately after execute we don't need to do anything here
      // unless we have rows specified, in which case we did not pipeline the initial sync call
      handleEmptyQuery(connection) {
        if (this.rows) {
          connection.sync();
        }
      }
      handleError(err, connection) {
        if (this._canceledDueToError) {
          err = this._canceledDueToError;
          this._canceledDueToError = false;
        }
        if (this.callback) {
          return this.callback(err);
        }
        this.emit("error", err);
      }
      handleReadyForQuery(con) {
        if (this._canceledDueToError) {
          return this.handleError(this._canceledDueToError, con);
        }
        if (this.callback) {
          try {
            this.callback(null, this._results);
          } catch (err) {
            process.nextTick(() => {
              throw err;
            });
          }
        }
        this.emit("end", this._results);
      }
      submit(connection) {
        if (typeof this.text !== "string" && typeof this.name !== "string") {
          return new Error("A query must have either text or a name. Supplying neither is unsupported.");
        }
        const previous = connection.parsedStatements[this.name] || connection.submittedNamedStatements[this.name];
        if (this.text && previous && this.text !== previous) {
          return new Error(\`Prepared statements must be unique - '\${this.name}' was used for a different statement\`);
        }
        if (this.values && !Array.isArray(this.values)) {
          return new Error("Query values must be an array");
        }
        if (this.requiresPreparation()) {
          connection.stream.cork && connection.stream.cork();
          try {
            this.prepare(connection);
          } finally {
            connection.stream.uncork && connection.stream.uncork();
          }
        } else {
          connection.query(this.text);
        }
        return null;
      }
      hasBeenParsed(connection) {
        return this.name && (connection.parsedStatements[this.name] !== void 0 || connection.submittedNamedStatements[this.name] !== void 0);
      }
      handlePortalSuspended(connection) {
        this._getRows(connection, this.rows);
      }
      _getRows(connection, rows) {
        connection.execute({
          portal: this.portal,
          rows
        });
        if (!rows) {
          connection.sync();
        } else {
          connection.flush();
        }
      }
      // http://developer.postgresql.org/pgdocs/postgres/protocol-flow.html#PROTOCOL-FLOW-EXT-QUERY
      prepare(connection) {
        if (!this.hasBeenParsed(connection)) {
          connection.parse({
            text: this.text,
            name: this.name,
            types: this.types
          });
          if (this.name) {
            connection.submittedNamedStatements[this.name] = this.text;
          }
        }
        try {
          connection.bind({
            portal: this.portal,
            statement: this.name,
            values: this.values,
            binary: this.binary,
            valueMapper: utils.prepareValue
          });
        } catch (err) {
          connection.close({ type: "S", name: this.name });
          connection.sync();
          this.handleError(err, connection);
          return;
        }
        connection.describe({
          type: "P",
          name: this.portal || ""
        });
        this._getRows(connection, this.rows);
      }
      handleCopyInResponse(connection) {
        connection.sendCopyFail("No source stream defined");
      }
      handleCopyData(msg, connection) {
      }
    };
    module2.exports = Query2;
  }
});

// node_modules/pg-protocol/dist/messages.js
var require_messages = __commonJS({
  "node_modules/pg-protocol/dist/messages.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.NoticeMessage = exports2.DataRowMessage = exports2.CommandCompleteMessage = exports2.ReadyForQueryMessage = exports2.NotificationResponseMessage = exports2.BackendKeyDataMessage = exports2.AuthenticationMD5Password = exports2.ParameterStatusMessage = exports2.ParameterDescriptionMessage = exports2.RowDescriptionMessage = exports2.Field = exports2.CopyResponse = exports2.CopyDataMessage = exports2.DatabaseError = exports2.copyDone = exports2.emptyQuery = exports2.replicationStart = exports2.portalSuspended = exports2.noData = exports2.closeComplete = exports2.bindComplete = exports2.parseComplete = void 0;
    exports2.parseComplete = {
      name: "parseComplete",
      length: 5
    };
    exports2.bindComplete = {
      name: "bindComplete",
      length: 5
    };
    exports2.closeComplete = {
      name: "closeComplete",
      length: 5
    };
    exports2.noData = {
      name: "noData",
      length: 5
    };
    exports2.portalSuspended = {
      name: "portalSuspended",
      length: 5
    };
    exports2.replicationStart = {
      name: "replicationStart",
      length: 4
    };
    exports2.emptyQuery = {
      name: "emptyQuery",
      length: 4
    };
    exports2.copyDone = {
      name: "copyDone",
      length: 4
    };
    var DatabaseError2 = class extends Error {
      constructor(message, length, name) {
        super(message);
        this.length = length;
        this.name = name;
      }
    };
    exports2.DatabaseError = DatabaseError2;
    var CopyDataMessage = class {
      constructor(length, chunk) {
        this.length = length;
        this.chunk = chunk;
        this.name = "copyData";
      }
    };
    exports2.CopyDataMessage = CopyDataMessage;
    var CopyResponse = class {
      constructor(length, name, binary, columnCount) {
        this.length = length;
        this.name = name;
        this.binary = binary;
        this.columnTypes = new Array(columnCount);
      }
    };
    exports2.CopyResponse = CopyResponse;
    var Field = class {
      constructor(name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, format) {
        this.name = name;
        this.tableID = tableID;
        this.columnID = columnID;
        this.dataTypeID = dataTypeID;
        this.dataTypeSize = dataTypeSize;
        this.dataTypeModifier = dataTypeModifier;
        this.format = format;
      }
    };
    exports2.Field = Field;
    var RowDescriptionMessage = class {
      constructor(length, fieldCount) {
        this.length = length;
        this.fieldCount = fieldCount;
        this.name = "rowDescription";
        this.fields = new Array(this.fieldCount);
      }
    };
    exports2.RowDescriptionMessage = RowDescriptionMessage;
    var ParameterDescriptionMessage = class {
      constructor(length, parameterCount) {
        this.length = length;
        this.parameterCount = parameterCount;
        this.name = "parameterDescription";
        this.dataTypeIDs = new Array(this.parameterCount);
      }
    };
    exports2.ParameterDescriptionMessage = ParameterDescriptionMessage;
    var ParameterStatusMessage = class {
      constructor(length, parameterName, parameterValue) {
        this.length = length;
        this.parameterName = parameterName;
        this.parameterValue = parameterValue;
        this.name = "parameterStatus";
      }
    };
    exports2.ParameterStatusMessage = ParameterStatusMessage;
    var AuthenticationMD5Password = class {
      constructor(length, salt) {
        this.length = length;
        this.salt = salt;
        this.name = "authenticationMD5Password";
      }
    };
    exports2.AuthenticationMD5Password = AuthenticationMD5Password;
    var BackendKeyDataMessage = class {
      constructor(length, processID, secretKey) {
        this.length = length;
        this.processID = processID;
        this.secretKey = secretKey;
        this.name = "backendKeyData";
      }
    };
    exports2.BackendKeyDataMessage = BackendKeyDataMessage;
    var NotificationResponseMessage = class {
      constructor(length, processId, channel, payload) {
        this.length = length;
        this.processId = processId;
        this.channel = channel;
        this.payload = payload;
        this.name = "notification";
      }
    };
    exports2.NotificationResponseMessage = NotificationResponseMessage;
    var ReadyForQueryMessage = class {
      constructor(length, status) {
        this.length = length;
        this.status = status;
        this.name = "readyForQuery";
      }
    };
    exports2.ReadyForQueryMessage = ReadyForQueryMessage;
    var CommandCompleteMessage = class {
      constructor(length, text) {
        this.length = length;
        this.text = text;
        this.name = "commandComplete";
      }
    };
    exports2.CommandCompleteMessage = CommandCompleteMessage;
    var DataRowMessage = class {
      constructor(length, fields) {
        this.length = length;
        this.fields = fields;
        this.name = "dataRow";
        this.fieldCount = fields.length;
      }
    };
    exports2.DataRowMessage = DataRowMessage;
    var NoticeMessage = class {
      constructor(length, message) {
        this.length = length;
        this.message = message;
        this.name = "notice";
      }
    };
    exports2.NoticeMessage = NoticeMessage;
  }
});

// node_modules/pg-protocol/dist/buffer-writer.js
var require_buffer_writer = __commonJS({
  "node_modules/pg-protocol/dist/buffer-writer.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.Writer = void 0;
    var Writer = class {
      constructor(size = 256) {
        this.size = size;
        this.offset = 5;
        this.headerPosition = 0;
        this.buffer = Buffer.allocUnsafe(size);
      }
      ensure(size) {
        const remaining = this.buffer.length - this.offset;
        if (remaining < size) {
          const oldBuffer = this.buffer;
          const newSize = oldBuffer.length + (oldBuffer.length >> 1) + size;
          this.buffer = Buffer.allocUnsafe(newSize);
          oldBuffer.copy(this.buffer, 0, 0, this.offset);
        }
      }
      addInt32(num) {
        this.ensure(4);
        this.buffer[this.offset++] = num >>> 24 & 255;
        this.buffer[this.offset++] = num >>> 16 & 255;
        this.buffer[this.offset++] = num >>> 8 & 255;
        this.buffer[this.offset++] = num >>> 0 & 255;
        return this;
      }
      addInt16(num) {
        this.ensure(2);
        this.buffer[this.offset++] = num >>> 8 & 255;
        this.buffer[this.offset++] = num >>> 0 & 255;
        return this;
      }
      addCString(string) {
        if (!string) {
          this.ensure(1);
        } else {
          const len = Buffer.byteLength(string);
          this.ensure(len + 1);
          this.buffer.write(string, this.offset, "utf-8");
          this.offset += len;
        }
        this.buffer[this.offset++] = 0;
        return this;
      }
      addString(string = "") {
        const len = Buffer.byteLength(string);
        this.ensure(len);
        this.buffer.write(string, this.offset);
        this.offset += len;
        return this;
      }
      // Write an Int32 byte-length prefix immediately followed by the string's UTF-8
      // bytes. Postgres' Bind wire format prefixes every parameter with its length,
      // and doing it in one method computes Buffer.byteLength ONCE \u2014 the previous
      // \`addInt32(Buffer.byteLength(s)).addString(s)\` pairing scanned the string
      // three times (byteLength for the prefix, byteLength again inside addString,
      // then the encode), which is costly for large text parameters.
      addInt32PrefixedString(string) {
        const len = Buffer.byteLength(string);
        this.ensure(4 + len);
        const buffer = this.buffer;
        let offset = this.offset;
        buffer[offset++] = len >>> 24 & 255;
        buffer[offset++] = len >>> 16 & 255;
        buffer[offset++] = len >>> 8 & 255;
        buffer[offset++] = len >>> 0 & 255;
        buffer.write(string, offset, "utf-8");
        this.offset = offset + len;
        return this;
      }
      add(otherBuffer) {
        this.ensure(otherBuffer.length);
        otherBuffer.copy(this.buffer, this.offset);
        this.offset += otherBuffer.length;
        return this;
      }
      /**
       * Appends an uninitialized block of {@link size} bytes to the buffer and returns its offset.
       */
      reserveUnsafe(size) {
        const offset = this.offset;
        this.ensure(size);
        this.offset += size;
        return offset;
      }
      join(code) {
        if (code) {
          this.buffer[this.headerPosition] = code;
          const length = this.offset - (this.headerPosition + 1);
          this.buffer.writeInt32BE(length, this.headerPosition + 1);
        }
        return this.buffer.slice(code ? 0 : 5, this.offset);
      }
      flush(code) {
        const result = this.join(code);
        this.offset = 5;
        this.headerPosition = 0;
        this.buffer = Buffer.allocUnsafe(this.size);
        return result;
      }
      clear() {
        this.offset = 5;
        this.headerPosition = 0;
      }
    };
    exports2.Writer = Writer;
  }
});

// node_modules/pg-protocol/dist/serializer.js
var require_serializer = __commonJS({
  "node_modules/pg-protocol/dist/serializer.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.serialize = void 0;
    var buffer_writer_1 = require_buffer_writer();
    var writer = new buffer_writer_1.Writer();
    var startup = (opts) => {
      writer.addInt16(3).addInt16(0);
      for (const key of Object.keys(opts)) {
        writer.addCString(key).addCString(opts[key]);
      }
      writer.addCString("client_encoding").addCString("UTF8");
      const bodyBuffer = writer.addCString("").flush();
      const length = bodyBuffer.length + 4;
      return new buffer_writer_1.Writer().addInt32(length).add(bodyBuffer).flush();
    };
    var requestSsl = () => {
      const response = Buffer.allocUnsafe(8);
      response.writeInt32BE(8, 0);
      response.writeInt32BE(80877103, 4);
      return response;
    };
    var password = (password2) => {
      return writer.addCString(password2).flush(
        112
        /* code.startup */
      );
    };
    var sendSASLInitialResponseMessage = function(mechanism, initialResponse) {
      writer.addCString(mechanism).addInt32PrefixedString(initialResponse);
      return writer.flush(
        112
        /* code.startup */
      );
    };
    var sendSCRAMClientFinalMessage = function(additionalData) {
      return writer.addString(additionalData).flush(
        112
        /* code.startup */
      );
    };
    var query = (text) => {
      return writer.addCString(text).flush(
        81
        /* code.query */
      );
    };
    var emptyArray = [];
    var parse = (query2) => {
      const name = query2.name || "";
      if (name.length > 63) {
        console.error("Warning! Postgres only supports 63 characters for query names.");
        console.error("You supplied %s (%s)", name, name.length);
        console.error("This can cause conflicts and silent errors executing queries");
      }
      const types2 = query2.types || emptyArray;
      const len = types2.length;
      const buffer = writer.addCString(name).addCString(query2.text).addInt16(len);
      for (let i = 0; i < len; i++) {
        buffer.addInt32(types2[i]);
      }
      return writer.flush(
        80
        /* code.parse */
      );
    };
    var writeValues = function(values, valueMapper, formatsOffset) {
      const len = values.length;
      for (let i = 0; i < len; i++) {
        const mappedVal = valueMapper ? valueMapper(values[i], i) : values[i];
        let formatByte = 0;
        if (mappedVal == null) {
          writer.addInt32(-1);
        } else if (mappedVal instanceof Buffer) {
          formatByte = 1;
          writer.addInt32(mappedVal.length);
          writer.add(mappedVal);
        } else {
          writer.addInt32PrefixedString(mappedVal);
        }
        const buf = writer.buffer;
        buf[formatsOffset++] = 0;
        buf[formatsOffset++] = formatByte;
      }
    };
    var bind = (config = {}) => {
      const portal = config.portal || "";
      const statement = config.statement || "";
      const binary = config.binary || false;
      const values = config.values || emptyArray;
      const len = values.length;
      writer.addCString(portal).addCString(statement);
      writer.addInt16(len);
      const formatsOffset = writer.reserveUnsafe(len * 2);
      writer.addInt16(len);
      try {
        writeValues(values, config.valueMapper, formatsOffset);
      } catch (err) {
        writer.clear();
        throw err;
      }
      writer.addInt16(1);
      writer.addInt16(
        binary ? 1 : 0
        /* ParamType.STRING */
      );
      return writer.flush(
        66
        /* code.bind */
      );
    };
    var emptyExecute = Buffer.from([69, 0, 0, 0, 9, 0, 0, 0, 0, 0]);
    var execute = (config) => {
      if (!config || !config.portal && !config.rows) {
        return emptyExecute;
      }
      const portal = config.portal || "";
      const rows = config.rows || 0;
      const portalLength = Buffer.byteLength(portal);
      const len = 4 + portalLength + 1 + 4;
      const buff = Buffer.allocUnsafe(1 + len);
      buff[0] = 69;
      buff.writeInt32BE(len, 1);
      buff.write(portal, 5, "utf-8");
      buff[portalLength + 5] = 0;
      buff.writeUInt32BE(rows, buff.length - 4);
      return buff;
    };
    var cancel = (processID, secretKey) => {
      const buffer = Buffer.allocUnsafe(16);
      buffer.writeInt32BE(16, 0);
      buffer.writeInt16BE(1234, 4);
      buffer.writeInt16BE(5678, 6);
      buffer.writeInt32BE(processID, 8);
      buffer.writeInt32BE(secretKey, 12);
      return buffer;
    };
    var cstringMessage = (code, string) => {
      const stringLen = Buffer.byteLength(string);
      const len = 4 + stringLen + 1;
      const buffer = Buffer.allocUnsafe(1 + len);
      buffer[0] = code;
      buffer.writeInt32BE(len, 1);
      buffer.write(string, 5, "utf-8");
      buffer[len] = 0;
      return buffer;
    };
    var emptyDescribePortal = writer.addCString("P").flush(
      68
      /* code.describe */
    );
    var emptyDescribeStatement = writer.addCString("S").flush(
      68
      /* code.describe */
    );
    var describe = (msg) => {
      return msg.name ? cstringMessage(68, \`\${msg.type}\${msg.name || ""}\`) : msg.type === "P" ? emptyDescribePortal : emptyDescribeStatement;
    };
    var close = (msg) => {
      const text = \`\${msg.type}\${msg.name || ""}\`;
      return cstringMessage(67, text);
    };
    var copyData = (chunk) => {
      return writer.add(chunk).flush(
        100
        /* code.copyFromChunk */
      );
    };
    var copyFail = (message) => {
      return cstringMessage(102, message);
    };
    var codeOnlyBuffer = (code) => Buffer.from([code, 0, 0, 0, 4]);
    var flushBuffer = codeOnlyBuffer(
      72
      /* code.flush */
    );
    var syncBuffer = codeOnlyBuffer(
      83
      /* code.sync */
    );
    var endBuffer = codeOnlyBuffer(
      88
      /* code.end */
    );
    var copyDoneBuffer = codeOnlyBuffer(
      99
      /* code.copyDone */
    );
    var serialize = {
      startup,
      password,
      requestSsl,
      sendSASLInitialResponseMessage,
      sendSCRAMClientFinalMessage,
      query,
      parse,
      bind,
      execute,
      describe,
      close,
      flush: () => flushBuffer,
      sync: () => syncBuffer,
      end: () => endBuffer,
      copyData,
      copyDone: () => copyDoneBuffer,
      copyFail,
      cancel
    };
    exports2.serialize = serialize;
  }
});

// node_modules/pg-protocol/dist/buffer-reader.js
var require_buffer_reader = __commonJS({
  "node_modules/pg-protocol/dist/buffer-reader.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.BufferReader = void 0;
    var BufferReader = class {
      constructor(offset = 0) {
        this.offset = offset;
        this.buffer = Buffer.allocUnsafe(0);
        this.encoding = "utf-8";
      }
      setBuffer(offset, buffer) {
        this.offset = offset;
        this.buffer = buffer;
      }
      int16() {
        const result = this.buffer.readInt16BE(this.offset);
        this.offset += 2;
        return result;
      }
      byte() {
        const result = this.buffer[this.offset];
        this.offset++;
        return result;
      }
      int32() {
        const result = this.buffer.readInt32BE(this.offset);
        this.offset += 4;
        return result;
      }
      uint32() {
        const result = this.buffer.readUInt32BE(this.offset);
        this.offset += 4;
        return result;
      }
      string(length) {
        const result = this.buffer.toString(this.encoding, this.offset, this.offset + length);
        this.offset += length;
        return result;
      }
      cstring() {
        const start = this.offset;
        let end = start;
        while (this.buffer[end++]) {
        }
        this.offset = end;
        return this.buffer.toString(this.encoding, start, end - 1);
      }
      bytes(length) {
        const result = this.buffer.slice(this.offset, this.offset + length);
        this.offset += length;
        return result;
      }
    };
    exports2.BufferReader = BufferReader;
  }
});

// node_modules/pg-protocol/dist/parser.js
var require_parser = __commonJS({
  "node_modules/pg-protocol/dist/parser.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.Parser = void 0;
    var messages_1 = require_messages();
    var buffer_reader_1 = require_buffer_reader();
    var CODE_LENGTH = 1;
    var LEN_LENGTH = 4;
    var HEADER_LENGTH = CODE_LENGTH + LEN_LENGTH;
    var LATEINIT_LENGTH = -1;
    var emptyBuffer = Buffer.allocUnsafe(0);
    var Parser = class {
      constructor(opts) {
        this.buffer = emptyBuffer;
        this.bufferLength = 0;
        this.bufferOffset = 0;
        this.reader = new buffer_reader_1.BufferReader();
        if ((opts === null || opts === void 0 ? void 0 : opts.mode) === "binary") {
          throw new Error("Binary mode not supported yet");
        }
        this.mode = (opts === null || opts === void 0 ? void 0 : opts.mode) || "text";
      }
      parse(buffer, callback) {
        this.mergeBuffer(buffer);
        const bufferFullLength = this.bufferOffset + this.bufferLength;
        let offset = this.bufferOffset;
        while (offset + HEADER_LENGTH <= bufferFullLength) {
          const code = this.buffer[offset];
          const length = this.buffer.readUInt32BE(offset + CODE_LENGTH);
          const fullMessageLength = CODE_LENGTH + length;
          if (fullMessageLength + offset <= bufferFullLength) {
            const message = this.handlePacket(offset + HEADER_LENGTH, code, length, this.buffer);
            callback(message);
            offset += fullMessageLength;
          } else {
            break;
          }
        }
        if (offset === bufferFullLength) {
          this.buffer = emptyBuffer;
          this.bufferLength = 0;
          this.bufferOffset = 0;
        } else {
          this.bufferLength = bufferFullLength - offset;
          this.bufferOffset = offset;
        }
      }
      mergeBuffer(buffer) {
        if (this.bufferLength > 0) {
          const newLength = this.bufferLength + buffer.byteLength;
          const newFullLength = newLength + this.bufferOffset;
          if (newFullLength > this.buffer.byteLength) {
            let newBuffer;
            if (newLength <= this.buffer.byteLength && this.bufferOffset >= this.bufferLength) {
              newBuffer = this.buffer;
            } else {
              let newBufferLength = this.buffer.byteLength * 2;
              while (newLength >= newBufferLength) {
                newBufferLength *= 2;
              }
              newBuffer = Buffer.allocUnsafe(newBufferLength);
            }
            this.buffer.copy(newBuffer, 0, this.bufferOffset, this.bufferOffset + this.bufferLength);
            this.buffer = newBuffer;
            this.bufferOffset = 0;
          }
          buffer.copy(this.buffer, this.bufferOffset + this.bufferLength);
          this.bufferLength = newLength;
        } else {
          this.buffer = buffer;
          this.bufferOffset = 0;
          this.bufferLength = buffer.byteLength;
        }
      }
      handlePacket(offset, code, length, bytes) {
        const { reader } = this;
        reader.setBuffer(offset, bytes);
        let message;
        switch (code) {
          case 50:
            message = messages_1.bindComplete;
            break;
          case 49:
            message = messages_1.parseComplete;
            break;
          case 51:
            message = messages_1.closeComplete;
            break;
          case 110:
            message = messages_1.noData;
            break;
          case 115:
            message = messages_1.portalSuspended;
            break;
          case 99:
            message = messages_1.copyDone;
            break;
          case 87:
            message = messages_1.replicationStart;
            break;
          case 73:
            message = messages_1.emptyQuery;
            break;
          case 68:
            message = parseDataRowMessage(reader);
            break;
          case 67:
            message = parseCommandCompleteMessage(reader);
            break;
          case 90:
            message = parseReadyForQueryMessage(reader);
            break;
          case 65:
            message = parseNotificationMessage(reader);
            break;
          case 82:
            message = parseAuthenticationResponse(reader, length);
            break;
          case 83:
            message = parseParameterStatusMessage(reader);
            break;
          case 75:
            message = parseBackendKeyData(reader);
            break;
          case 69:
            message = parseErrorMessage(reader, "error");
            break;
          case 78:
            message = parseErrorMessage(reader, "notice");
            break;
          case 84:
            message = parseRowDescriptionMessage(reader);
            break;
          case 116:
            message = parseParameterDescriptionMessage(reader);
            break;
          case 71:
            message = parseCopyInMessage(reader);
            break;
          case 72:
            message = parseCopyOutMessage(reader);
            break;
          case 100:
            message = parseCopyData(reader, length);
            break;
          default:
            return new messages_1.DatabaseError("received invalid response: " + code.toString(16), length, "error");
        }
        reader.setBuffer(0, emptyBuffer);
        message.length = length;
        return message;
      }
    };
    exports2.Parser = Parser;
    var parseReadyForQueryMessage = (reader) => {
      const status = reader.string(1);
      return new messages_1.ReadyForQueryMessage(LATEINIT_LENGTH, status);
    };
    var parseCommandCompleteMessage = (reader) => {
      const text = reader.cstring();
      return new messages_1.CommandCompleteMessage(LATEINIT_LENGTH, text);
    };
    var parseCopyData = (reader, length) => {
      const chunk = reader.bytes(length - 4);
      return new messages_1.CopyDataMessage(LATEINIT_LENGTH, chunk);
    };
    var parseCopyInMessage = (reader) => parseCopyMessage(reader, "copyInResponse");
    var parseCopyOutMessage = (reader) => parseCopyMessage(reader, "copyOutResponse");
    var parseCopyMessage = (reader, messageName) => {
      const isBinary = reader.byte() !== 0;
      const columnCount = reader.int16();
      const message = new messages_1.CopyResponse(LATEINIT_LENGTH, messageName, isBinary, columnCount);
      for (let i = 0; i < columnCount; i++) {
        message.columnTypes[i] = reader.int16();
      }
      return message;
    };
    var parseNotificationMessage = (reader) => {
      const processId = reader.int32();
      const channel = reader.cstring();
      const payload = reader.cstring();
      return new messages_1.NotificationResponseMessage(LATEINIT_LENGTH, processId, channel, payload);
    };
    var parseRowDescriptionMessage = (reader) => {
      const fieldCount = reader.int16();
      const message = new messages_1.RowDescriptionMessage(LATEINIT_LENGTH, fieldCount);
      for (let i = 0; i < fieldCount; i++) {
        message.fields[i] = parseField(reader);
      }
      return message;
    };
    var parseField = (reader) => {
      const name = reader.cstring();
      const tableID = reader.uint32();
      const columnID = reader.int16();
      const dataTypeID = reader.uint32();
      const dataTypeSize = reader.int16();
      const dataTypeModifier = reader.int32();
      const mode = reader.int16() === 0 ? "text" : "binary";
      return new messages_1.Field(name, tableID, columnID, dataTypeID, dataTypeSize, dataTypeModifier, mode);
    };
    var parseParameterDescriptionMessage = (reader) => {
      const parameterCount = reader.int16();
      const message = new messages_1.ParameterDescriptionMessage(LATEINIT_LENGTH, parameterCount);
      for (let i = 0; i < parameterCount; i++) {
        message.dataTypeIDs[i] = reader.uint32();
      }
      return message;
    };
    var parseDataRowMessage = (reader) => {
      const fieldCount = reader.int16();
      const fields = new Array(fieldCount);
      for (let i = 0; i < fieldCount; i++) {
        const len = reader.int32();
        fields[i] = len === -1 ? null : reader.string(len);
      }
      return new messages_1.DataRowMessage(LATEINIT_LENGTH, fields);
    };
    var parseParameterStatusMessage = (reader) => {
      const name = reader.cstring();
      const value = reader.cstring();
      return new messages_1.ParameterStatusMessage(LATEINIT_LENGTH, name, value);
    };
    var parseBackendKeyData = (reader) => {
      const processID = reader.int32();
      const secretKey = reader.int32();
      return new messages_1.BackendKeyDataMessage(LATEINIT_LENGTH, processID, secretKey);
    };
    var parseAuthenticationResponse = (reader, length) => {
      const code = reader.int32();
      const message = {
        name: "authenticationOk",
        length
      };
      switch (code) {
        case 0:
          break;
        case 3:
          if (message.length === 8) {
            message.name = "authenticationCleartextPassword";
          }
          break;
        case 5:
          if (message.length === 12) {
            message.name = "authenticationMD5Password";
            const salt = reader.bytes(4);
            return new messages_1.AuthenticationMD5Password(LATEINIT_LENGTH, salt);
          }
          break;
        case 10:
          {
            message.name = "authenticationSASL";
            message.mechanisms = [];
            let mechanism;
            do {
              mechanism = reader.cstring();
              if (mechanism) {
                message.mechanisms.push(mechanism);
              }
            } while (mechanism);
          }
          break;
        case 11:
          message.name = "authenticationSASLContinue";
          message.data = reader.string(length - 8);
          break;
        case 12:
          message.name = "authenticationSASLFinal";
          message.data = reader.string(length - 8);
          break;
        default:
          throw new Error("Unknown authenticationOk message type " + code);
      }
      return message;
    };
    var parseErrorMessage = (reader, name) => {
      const fields = {};
      let fieldType = reader.string(1);
      while (fieldType !== "\\0") {
        fields[fieldType] = reader.cstring();
        fieldType = reader.string(1);
      }
      const messageValue = fields.M;
      const message = name === "notice" ? new messages_1.NoticeMessage(LATEINIT_LENGTH, messageValue) : new messages_1.DatabaseError(messageValue, LATEINIT_LENGTH, name);
      message.severity = fields.S;
      message.code = fields.C;
      message.detail = fields.D;
      message.hint = fields.H;
      message.position = fields.P;
      message.internalPosition = fields.p;
      message.internalQuery = fields.q;
      message.where = fields.W;
      message.schema = fields.s;
      message.table = fields.t;
      message.column = fields.c;
      message.dataType = fields.d;
      message.constraint = fields.n;
      message.file = fields.F;
      message.line = fields.L;
      message.routine = fields.R;
      return message;
    };
  }
});

// node_modules/pg-protocol/dist/index.js
var require_dist = __commonJS({
  "node_modules/pg-protocol/dist/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.DatabaseError = exports2.serialize = void 0;
    exports2.parse = parse;
    var messages_1 = require_messages();
    Object.defineProperty(exports2, "DatabaseError", { enumerable: true, get: function() {
      return messages_1.DatabaseError;
    } });
    var serializer_1 = require_serializer();
    Object.defineProperty(exports2, "serialize", { enumerable: true, get: function() {
      return serializer_1.serialize;
    } });
    var parser_1 = require_parser();
    function parse(stream, callback) {
      const parser = new parser_1.Parser();
      stream.on("data", (buffer) => parser.parse(buffer, callback));
      return new Promise((resolve) => stream.on("end", () => resolve()));
    }
  }
});

// node_modules/pg-cloudflare/dist/empty.js
var require_empty = __commonJS({
  "node_modules/pg-cloudflare/dist/empty.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.default = {};
  }
});

// node_modules/pg/lib/stream.js
var require_stream = __commonJS({
  "node_modules/pg/lib/stream.js"(exports2, module2) {
    var { getStream, getSecureStream } = getStreamFuncs();
    module2.exports = {
      /**
       * Get a socket stream compatible with the current runtime environment.
       * @returns {Duplex}
       */
      getStream,
      /**
       * Get a TLS secured socket, compatible with the current environment,
       * using the socket and other settings given in \`options\`.
       * @returns {Duplex}
       */
      getSecureStream
    };
    function getNodejsStreamFuncs() {
      function getStream2(ssl) {
        const net = require("net");
        return new net.Socket();
      }
      function getSecureStream2(options) {
        const tls = require("tls");
        return tls.connect(options);
      }
      return {
        getStream: getStream2,
        getSecureStream: getSecureStream2
      };
    }
    function getCloudflareStreamFuncs() {
      function getStream2(ssl) {
        const { CloudflareSocket } = require_empty();
        return new CloudflareSocket(ssl);
      }
      function getSecureStream2(options) {
        options.socket.startTls(options);
        return options.socket;
      }
      return {
        getStream: getStream2,
        getSecureStream: getSecureStream2
      };
    }
    function isCloudflareRuntime() {
      if (typeof navigator === "object" && navigator !== null && typeof navigator.userAgent === "string") {
        return navigator.userAgent === "Cloudflare-Workers";
      }
      if (typeof Response === "function") {
        const resp = new Response(null, { cf: { thing: true } });
        if (typeof resp.cf === "object" && resp.cf !== null && resp.cf.thing) {
          return true;
        }
      }
      return false;
    }
    function getStreamFuncs() {
      if (isCloudflareRuntime()) {
        return getCloudflareStreamFuncs();
      }
      return getNodejsStreamFuncs();
    }
  }
});

// node_modules/pg/lib/connection.js
var require_connection = __commonJS({
  "node_modules/pg/lib/connection.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events").EventEmitter;
    var { parse, serialize } = require_dist();
    var stream = require_stream();
    var { getStream } = stream;
    var flushBuffer = serialize.flush();
    var syncBuffer = serialize.sync();
    var endBuffer = serialize.end();
    var Connection2 = class extends EventEmitter {
      constructor(config) {
        super();
        config = config || {};
        this.stream = config.stream || getStream(config.ssl);
        if (typeof this.stream === "function") {
          this.stream = this.stream(config);
        }
        this._keepAlive = config.keepAlive;
        this._keepAliveInitialDelayMillis = config.keepAliveInitialDelayMillis;
        this.parsedStatements = {};
        this.submittedNamedStatements = {};
        this.ssl = config.ssl || false;
        this.sslNegotiation = config.sslNegotiation || "postgres";
        this._ending = false;
        this._emitMessage = false;
        const self = this;
        this.on("newListener", function(eventName) {
          if (eventName === "message") {
            self._emitMessage = true;
          }
        });
      }
      connect(port, host) {
        const self = this;
        this._connecting = true;
        this.stream.setNoDelay(true);
        this.stream.connect(port, host);
        this.stream.once("connect", function() {
          if (self._keepAlive) {
            self.stream.setKeepAlive(true, self._keepAliveInitialDelayMillis);
          }
          self.emit("connect");
        });
        const reportStreamError = function(error) {
          if (self._ending && (error.code === "ECONNRESET" || error.code === "EPIPE")) {
            return;
          }
          self.emit("error", error);
        };
        this.stream.on("error", reportStreamError);
        this.stream.on("close", function() {
          self.emit("end");
        });
        if (!this.ssl) {
          return this.attachListeners(this.stream);
        }
        if (this.sslNegotiation === "direct") {
          return this.stream.once("connect", function() {
            self.upgradeToSSL(host, reportStreamError);
          });
        }
        this.stream.once("data", function(buffer) {
          const responseCode = buffer.toString("utf8");
          switch (responseCode) {
            case "S":
              break;
            case "N":
              self.stream.end();
              return self.emit("error", new Error("The server does not support SSL connections"));
            default:
              self.stream.end();
              return self.emit("error", new Error("There was an error establishing an SSL connection"));
          }
          self.upgradeToSSL(host, reportStreamError);
        });
      }
      upgradeToSSL(host, reportStreamError) {
        const self = this;
        const options = {
          socket: self.stream,
          // tls.connect checks the server identity against \`servername\`, falling
          // back to \`host\` and then to 'localhost'. \`servername\` must stay unset
          // for IP addresses (see below), so \`host\` is needed to keep certificate
          // validation working when connecting to an IP address.
          host
        };
        if (self.ssl !== true) {
          Object.assign(options, self.ssl);
          if ("key" in self.ssl) {
            options.key = self.ssl.key;
          }
        }
        if (self.sslNegotiation === "direct") {
          options.ALPNProtocols = ["postgresql"];
        }
        const net = require("net");
        if (net.isIP && net.isIP(host) === 0) {
          options.servername = host;
        }
        try {
          self.stream = stream.getSecureStream(options);
        } catch (err) {
          return self.emit("error", err);
        }
        self.attachListeners(self.stream);
        self.stream.on("error", reportStreamError);
        self.emit("sslconnect");
      }
      attachListeners(stream2) {
        parse(stream2, (msg) => {
          const eventName = msg.name === "error" ? "errorMessage" : msg.name;
          if (this._emitMessage) {
            this.emit("message", msg);
          }
          this.emit(eventName, msg);
        });
      }
      requestSsl() {
        this.stream.write(serialize.requestSsl());
      }
      startup(config) {
        this.stream.write(serialize.startup(config));
      }
      cancel(processID, secretKey) {
        this._send(serialize.cancel(processID, secretKey));
      }
      password(password) {
        this._send(serialize.password(password));
      }
      sendSASLInitialResponseMessage(mechanism, initialResponse) {
        this._send(serialize.sendSASLInitialResponseMessage(mechanism, initialResponse));
      }
      sendSCRAMClientFinalMessage(additionalData) {
        this._send(serialize.sendSCRAMClientFinalMessage(additionalData));
      }
      _send(buffer) {
        if (!this.stream.writable) {
          return false;
        }
        return this.stream.write(buffer);
      }
      query(text) {
        this._send(serialize.query(text));
      }
      // send parse message
      parse(query) {
        this._send(serialize.parse(query));
      }
      // send bind message
      bind(config) {
        this._send(serialize.bind(config));
      }
      // send execute message
      execute(config) {
        this._send(serialize.execute(config));
      }
      flush() {
        if (this.stream.writable) {
          this.stream.write(flushBuffer);
        }
      }
      sync() {
        this._send(syncBuffer);
      }
      ref() {
        this.stream.ref();
      }
      unref() {
        this.stream.unref();
      }
      end() {
        this._ending = true;
        if (!this._connecting || !this.stream.writable) {
          this.stream.end();
          return;
        }
        return this.stream.write(endBuffer, () => {
          this.stream.end();
        });
      }
      close(msg) {
        this._send(serialize.close(msg));
      }
      describe(msg) {
        this._send(serialize.describe(msg));
      }
      sendCopyFromChunk(chunk) {
        this._send(serialize.copyData(chunk));
      }
      endCopyFrom() {
        this._send(serialize.copyDone());
      }
      sendCopyFail(msg) {
        this._send(serialize.copyFail(msg));
      }
    };
    module2.exports = Connection2;
  }
});

// node_modules/split2/index.js
var require_split2 = __commonJS({
  "node_modules/split2/index.js"(exports2, module2) {
    "use strict";
    var { Transform } = require("stream");
    var { StringDecoder } = require("string_decoder");
    var kLast = Symbol("last");
    var kDecoder = Symbol("decoder");
    function transform(chunk, enc, cb) {
      let list;
      if (this.overflow) {
        const buf = this[kDecoder].write(chunk);
        list = buf.split(this.matcher);
        if (list.length === 1) return cb();
        list.shift();
        this.overflow = false;
      } else {
        this[kLast] += this[kDecoder].write(chunk);
        list = this[kLast].split(this.matcher);
      }
      this[kLast] = list.pop();
      for (let i = 0; i < list.length; i++) {
        try {
          push(this, this.mapper(list[i]));
        } catch (error) {
          return cb(error);
        }
      }
      this.overflow = this[kLast].length > this.maxLength;
      if (this.overflow && !this.skipOverflow) {
        cb(new Error("maximum buffer reached"));
        return;
      }
      cb();
    }
    function flush(cb) {
      this[kLast] += this[kDecoder].end();
      if (this[kLast]) {
        try {
          push(this, this.mapper(this[kLast]));
        } catch (error) {
          return cb(error);
        }
      }
      cb();
    }
    function push(self, val) {
      if (val !== void 0) {
        self.push(val);
      }
    }
    function noop(incoming) {
      return incoming;
    }
    function split(matcher, mapper, options) {
      matcher = matcher || /\\r?\\n/;
      mapper = mapper || noop;
      options = options || {};
      switch (arguments.length) {
        case 1:
          if (typeof matcher === "function") {
            mapper = matcher;
            matcher = /\\r?\\n/;
          } else if (typeof matcher === "object" && !(matcher instanceof RegExp) && !matcher[Symbol.split]) {
            options = matcher;
            matcher = /\\r?\\n/;
          }
          break;
        case 2:
          if (typeof matcher === "function") {
            options = mapper;
            mapper = matcher;
            matcher = /\\r?\\n/;
          } else if (typeof mapper === "object") {
            options = mapper;
            mapper = noop;
          }
      }
      options = Object.assign({}, options);
      options.autoDestroy = true;
      options.transform = transform;
      options.flush = flush;
      options.readableObjectMode = true;
      const stream = new Transform(options);
      stream[kLast] = "";
      stream[kDecoder] = new StringDecoder("utf8");
      stream.matcher = matcher;
      stream.mapper = mapper;
      stream.maxLength = options.maxLength;
      stream.skipOverflow = options.skipOverflow || false;
      stream.overflow = false;
      stream._destroy = function(err, cb) {
        this._writableState.errorEmitted = false;
        cb(err);
      };
      return stream;
    }
    module2.exports = split;
  }
});

// node_modules/pgpass/lib/helper.js
var require_helper = __commonJS({
  "node_modules/pgpass/lib/helper.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var Stream = require("stream").Stream;
    var split = require_split2();
    var util = require("util");
    var defaultPort = 5432;
    var isWin = process.platform === "win32";
    var warnStream = process.stderr;
    var S_IRWXG = 56;
    var S_IRWXO = 7;
    var S_IFMT = 61440;
    var S_IFREG = 32768;
    function isRegFile(mode) {
      return (mode & S_IFMT) == S_IFREG;
    }
    var fieldNames = ["host", "port", "database", "user", "password"];
    var nrOfFields = fieldNames.length;
    var passKey = fieldNames[nrOfFields - 1];
    function warn() {
      var isWritable = warnStream instanceof Stream && true === warnStream.writable;
      if (isWritable) {
        var args = Array.prototype.slice.call(arguments).concat("\\n");
        warnStream.write(util.format.apply(util, args));
      }
    }
    Object.defineProperty(module2.exports, "isWin", {
      get: function() {
        return isWin;
      },
      set: function(val) {
        isWin = val;
      }
    });
    module2.exports.warnTo = function(stream) {
      var old = warnStream;
      warnStream = stream;
      return old;
    };
    module2.exports.getFileName = function(rawEnv) {
      var env = rawEnv || process.env;
      var file = env.PGPASSFILE || (isWin ? path.join(env.APPDATA || "./", "postgresql", "pgpass.conf") : path.join(env.HOME || "./", ".pgpass"));
      return file;
    };
    module2.exports.usePgPass = function(stats, fname) {
      if (Object.prototype.hasOwnProperty.call(process.env, "PGPASSWORD")) {
        return false;
      }
      if (isWin) {
        return true;
      }
      fname = fname || "<unkn>";
      if (!isRegFile(stats.mode)) {
        warn('WARNING: password file "%s" is not a plain file', fname);
        return false;
      }
      if (stats.mode & (S_IRWXG | S_IRWXO)) {
        warn('WARNING: password file "%s" has group or world access; permissions should be u=rw (0600) or less', fname);
        return false;
      }
      return true;
    };
    var matcher = module2.exports.match = function(connInfo, entry) {
      return fieldNames.slice(0, -1).reduce(function(prev, field, idx) {
        if (idx == 1) {
          if (Number(connInfo[field] || defaultPort) === Number(entry[field])) {
            return prev && true;
          }
        }
        return prev && (entry[field] === "*" || entry[field] === connInfo[field]);
      }, true);
    };
    module2.exports.getPassword = function(connInfo, stream, cb) {
      var pass;
      var lineStream = stream.pipe(split());
      function onLine(line) {
        var entry = parseLine(line);
        if (entry && isValidEntry(entry) && matcher(connInfo, entry)) {
          pass = entry[passKey];
          lineStream.end();
        }
      }
      var onEnd = function() {
        stream.destroy();
        cb(pass);
      };
      var onErr = function(err) {
        stream.destroy();
        warn("WARNING: error on reading file: %s", err);
        cb(void 0);
      };
      stream.on("error", onErr);
      lineStream.on("data", onLine).on("end", onEnd).on("error", onErr);
    };
    var parseLine = module2.exports.parseLine = function(line) {
      if (line.length < 11 || line.match(/^\\s+#/)) {
        return null;
      }
      var curChar = "";
      var prevChar = "";
      var fieldIdx = 0;
      var startIdx = 0;
      var endIdx = 0;
      var obj = {};
      var isLastField = false;
      var addToObj = function(idx, i0, i1) {
        var field = line.substring(i0, i1);
        if (!Object.hasOwnProperty.call(process.env, "PGPASS_NO_DEESCAPE")) {
          field = field.replace(/\\\\([:\\\\])/g, "$1");
        }
        obj[fieldNames[idx]] = field;
      };
      for (var i = 0; i < line.length - 1; i += 1) {
        curChar = line.charAt(i + 1);
        prevChar = line.charAt(i);
        isLastField = fieldIdx == nrOfFields - 1;
        if (isLastField) {
          addToObj(fieldIdx, startIdx);
          break;
        }
        if (i >= 0 && curChar == ":" && prevChar !== "\\\\") {
          addToObj(fieldIdx, startIdx, i + 1);
          startIdx = i + 2;
          fieldIdx += 1;
        }
      }
      obj = Object.keys(obj).length === nrOfFields ? obj : null;
      return obj;
    };
    var isValidEntry = module2.exports.isValidEntry = function(entry) {
      var rules = {
        // host
        0: function(x) {
          return x.length > 0;
        },
        // port
        1: function(x) {
          if (x === "*") {
            return true;
          }
          x = Number(x);
          return isFinite(x) && x > 0 && x < 9007199254740992 && Math.floor(x) === x;
        },
        // database
        2: function(x) {
          return x.length > 0;
        },
        // username
        3: function(x) {
          return x.length > 0;
        },
        // password
        4: function(x) {
          return x.length > 0;
        }
      };
      for (var idx = 0; idx < fieldNames.length; idx += 1) {
        var rule = rules[idx];
        var value = entry[fieldNames[idx]] || "";
        var res = rule(value);
        if (!res) {
          return false;
        }
      }
      return true;
    };
  }
});

// node_modules/pgpass/lib/index.js
var require_lib = __commonJS({
  "node_modules/pgpass/lib/index.js"(exports2, module2) {
    "use strict";
    var path = require("path");
    var fs = require("fs");
    var helper = require_helper();
    module2.exports = function(connInfo, cb) {
      var file = helper.getFileName();
      fs.stat(file, function(err, stat) {
        if (err || !helper.usePgPass(stat, file)) {
          return cb(void 0);
        }
        var st = fs.createReadStream(file);
        helper.getPassword(connInfo, st, cb);
      });
    };
    module2.exports.warnTo = helper.warnTo;
  }
});

// node_modules/pg/lib/client.js
var require_client = __commonJS({
  "node_modules/pg/lib/client.js"(exports2, module2) {
    var EventEmitter = require("events").EventEmitter;
    var utils = require_utils();
    var nodeUtils = require("util");
    var sasl = require_sasl();
    var TypeOverrides2 = require_type_overrides();
    var ConnectionParameters = require_connection_parameters();
    var Query2 = require_query();
    var defaults2 = require_defaults();
    var Connection2 = require_connection();
    var crypto = require_utils2();
    var activeQueryDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Client.activeQuery is deprecated and will be removed in pg@9.0"
    );
    var queryQueueDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Client.queryQueue is deprecated and will be removed in pg@9.0."
    );
    var pgPassDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "pgpass support is deprecated and will be removed in pg@9.0. You can provide an async function as the password property to the Client/Pool constructor that returns a password instead. Within this function you can call the pgpass module in your own code."
    );
    var byoPromiseDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Passing a custom Promise implementation to the Client/Pool constructor is deprecated and will be removed in pg@9.0."
    );
    var queryQueueLengthDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead."
    );
    function coerceNumberOrDefault(value, defaultValue) {
      if (typeof value === "number") {
        return Number.isFinite(value) ? value : defaultValue;
      }
      if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value);
        return Number.isFinite(n) ? n : defaultValue;
      }
      return defaultValue;
    }
    var Client2 = class extends EventEmitter {
      constructor(config) {
        super();
        this.connectionParameters = new ConnectionParameters(config);
        this.user = this.connectionParameters.user;
        this.database = this.connectionParameters.database;
        this.port = this.connectionParameters.port;
        this.host = this.connectionParameters.host;
        Object.defineProperty(this, "password", {
          configurable: true,
          enumerable: false,
          writable: true,
          value: this.connectionParameters.password
        });
        this.replication = this.connectionParameters.replication;
        const c = config || {};
        if (c.Promise) {
          byoPromiseDeprecationNotice();
        }
        this._Promise = c.Promise || global.Promise;
        this._types = new TypeOverrides2(c.types);
        this._ending = false;
        this._ended = false;
        this._connecting = false;
        this._connected = false;
        this._connectionError = false;
        this._queryable = true;
        this._activeQuery = null;
        this._txStatus = null;
        this.enableChannelBinding = Boolean(c.enableChannelBinding);
        this.scramMaxIterations = coerceNumberOrDefault(c.scramMaxIterations, sasl.DEFAULT_MAX_SCRAM_ITERATIONS);
        this.connection = c.connection || new Connection2({
          stream: c.stream,
          ssl: this.connectionParameters.ssl,
          sslNegotiation: this.connectionParameters.sslnegotiation,
          keepAlive: c.keepAlive || false,
          keepAliveInitialDelayMillis: c.keepAliveInitialDelayMillis || 0,
          encoding: this.connectionParameters.client_encoding || "utf8"
        });
        this._queryQueue = [];
        this._sentQueryQueue = [];
        this.pipeline = Boolean(c.pipeline);
        this.binary = c.binary || defaults2.binary;
        this.processID = null;
        this.secretKey = null;
        this.ssl = this.connectionParameters.ssl || false;
        this.sslNegotiation = this.connectionParameters.sslnegotiation || "postgres";
        if (this.ssl && this.ssl.key) {
          Object.defineProperty(this.ssl, "key", {
            enumerable: false
          });
        }
        this._connectionTimeoutMillis = c.connectionTimeoutMillis || 0;
      }
      get activeQuery() {
        activeQueryDeprecationNotice();
        return this._activeQuery;
      }
      set activeQuery(val) {
        activeQueryDeprecationNotice();
        this._activeQuery = val;
      }
      _getActiveQuery() {
        return this._activeQuery;
      }
      _errorAllQueries(err) {
        const enqueueError = (query) => {
          process.nextTick(() => {
            query.handleError(err, this.connection);
          });
        };
        const activeQuery = this._getActiveQuery();
        if (activeQuery) {
          enqueueError(activeQuery);
          this._activeQuery = null;
        }
        this._sentQueryQueue.forEach(enqueueError);
        this._sentQueryQueue.length = 0;
        this._queryQueue.forEach(enqueueError);
        this._queryQueue.length = 0;
      }
      _connect(callback) {
        const self = this;
        const con = this.connection;
        this._connectionCallback = callback;
        if (this._connecting || this._connected) {
          const err = new Error("Client has already been connected. You cannot reuse a client.");
          process.nextTick(() => {
            callback(err);
          });
          return;
        }
        this._connecting = true;
        if (this._connectionTimeoutMillis > 0) {
          this.connectionTimeoutHandle = setTimeout(() => {
            con._ending = true;
            con.stream.destroy(new Error("timeout expired"));
          }, this._connectionTimeoutMillis);
          if (this.connectionTimeoutHandle.unref) {
            this.connectionTimeoutHandle.unref();
          }
        }
        if (this.host && this.host.indexOf("/") === 0) {
          con.connect(this.host + "/.s.PGSQL." + this.port);
        } else {
          con.connect(this.port, this.host);
        }
        con.on("connect", function() {
          if (self.ssl) {
            if (self.sslNegotiation !== "direct") {
              con.requestSsl();
            }
          } else {
            con.startup(self.getStartupConf());
          }
        });
        con.on("sslconnect", function() {
          con.startup(self.getStartupConf());
        });
        this._attachListeners(con);
        con.once("end", () => {
          const error = this._ending ? new Error("Connection terminated") : new Error("Connection terminated unexpectedly");
          clearTimeout(this.connectionTimeoutHandle);
          this._errorAllQueries(error);
          this._ended = true;
          if (!this._ending) {
            if (this._connecting && !this._connectionError) {
              if (this._connectionCallback) {
                this._connectionCallback(error);
              } else {
                this._handleErrorEvent(error);
              }
            } else if (!this._connectionError) {
              this._handleErrorEvent(error);
            }
          }
          process.nextTick(() => {
            this.emit("end");
          });
        });
      }
      connect(callback) {
        if (callback) {
          this._connect(callback);
          return;
        }
        return new this._Promise((resolve, reject) => {
          this._connect((error) => {
            if (error) {
              reject(error);
            } else {
              resolve(this);
            }
          });
        });
      }
      _attachListeners(con) {
        con.on("authenticationCleartextPassword", this._handleAuthCleartextPassword.bind(this));
        con.on("authenticationMD5Password", this._handleAuthMD5Password.bind(this));
        con.on("authenticationSASL", this._handleAuthSASL.bind(this));
        con.on("authenticationSASLContinue", this._handleAuthSASLContinue.bind(this));
        con.on("authenticationSASLFinal", this._handleAuthSASLFinal.bind(this));
        con.on("backendKeyData", this._handleBackendKeyData.bind(this));
        con.on("error", this._handleErrorEvent.bind(this));
        con.on("errorMessage", this._handleErrorMessage.bind(this));
        con.on("readyForQuery", this._handleReadyForQuery.bind(this));
        con.on("notice", this._handleNotice.bind(this));
        con.on("rowDescription", this._handleRowDescription.bind(this));
        con.on("dataRow", this._handleDataRow.bind(this));
        con.on("portalSuspended", this._handlePortalSuspended.bind(this));
        con.on("emptyQuery", this._handleEmptyQuery.bind(this));
        con.on("commandComplete", this._handleCommandComplete.bind(this));
        con.on("parseComplete", this._handleParseComplete.bind(this));
        con.on("copyInResponse", this._handleCopyInResponse.bind(this));
        con.on("copyData", this._handleCopyData.bind(this));
        con.on("notification", this._handleNotification.bind(this));
      }
      _getPassword(cb) {
        const con = this.connection;
        if (typeof this.password === "function") {
          this._Promise.resolve().then(() => this.password(this.connectionParameters)).then((pass) => {
            if (pass !== void 0) {
              if (typeof pass !== "string") {
                con.emit("error", new TypeError("Password must be a string"));
                return;
              }
              this.connectionParameters.password = this.password = pass;
            } else {
              this.connectionParameters.password = this.password = null;
            }
            cb();
          }).catch((err) => {
            con.emit("error", err);
          });
        } else if (this.password !== null) {
          cb();
        } else {
          try {
            const pgPass = require_lib();
            pgPass(this.connectionParameters, (pass) => {
              if (void 0 !== pass) {
                pgPassDeprecationNotice();
                this.connectionParameters.password = this.password = pass;
              }
              cb();
            });
          } catch (e) {
            this.emit("error", e);
          }
        }
      }
      _handleAuthCleartextPassword(msg) {
        this._getPassword(() => {
          this.connection.password(this.password);
        });
      }
      _handleAuthMD5Password(msg) {
        this._getPassword(async () => {
          try {
            const hashedPassword = await crypto.postgresMd5PasswordHash(this.user, this.password, msg.salt);
            this.connection.password(hashedPassword);
          } catch (e) {
            this.emit("error", e);
          }
        });
      }
      _handleAuthSASL(msg) {
        this._getPassword(() => {
          try {
            this.saslSession = sasl.startSession(
              msg.mechanisms,
              this.enableChannelBinding && this.connection.stream,
              this.scramMaxIterations
            );
            this.connection.sendSASLInitialResponseMessage(this.saslSession.mechanism, this.saslSession.response);
          } catch (err) {
            this.connection.emit("error", err);
          }
        });
      }
      async _handleAuthSASLContinue(msg) {
        try {
          await sasl.continueSession(
            this.saslSession,
            this.password,
            msg.data,
            this.enableChannelBinding && this.connection.stream
          );
          this.connection.sendSCRAMClientFinalMessage(this.saslSession.response);
        } catch (err) {
          this.connection.emit("error", err);
        }
      }
      _handleAuthSASLFinal(msg) {
        try {
          sasl.finalizeSession(this.saslSession, msg.data);
          this.saslSession = null;
        } catch (err) {
          this.connection.emit("error", err);
        }
      }
      _handleBackendKeyData(msg) {
        this.processID = msg.processID;
        this.secretKey = msg.secretKey;
      }
      _handleReadyForQuery(msg) {
        if (this._connecting) {
          this._connecting = false;
          this._connected = true;
          clearTimeout(this.connectionTimeoutHandle);
          if (this._connectionCallback) {
            this._connectionCallback(null, this);
            this._connectionCallback = null;
          }
          this.emit("connect");
        }
        const activeQuery = this._getActiveQuery();
        this._activeQuery = null;
        this._txStatus = msg?.status ?? null;
        this.readyForQuery = true;
        if (activeQuery) {
          activeQuery.handleReadyForQuery(this.connection);
        }
        this._pulseQueryQueue();
      }
      // if we receive an error event or error message
      // during the connection process we handle it here
      _handleErrorWhileConnecting(err) {
        if (this._connectionError) {
          return;
        }
        this._connectionError = true;
        clearTimeout(this.connectionTimeoutHandle);
        if (this._connectionCallback) {
          return this._connectionCallback(err);
        }
        this.emit("error", err);
      }
      // if we're connected and we receive an error event from the connection
      // this means the socket is dead - do a hard abort of all queries and emit
      // the socket error on the client as well
      _handleErrorEvent(err) {
        if (this._connecting) {
          return this._handleErrorWhileConnecting(err);
        }
        this._queryable = false;
        this._errorAllQueries(err);
        this.emit("error", err);
      }
      // handle error messages from the postgres backend
      _handleErrorMessage(msg) {
        if (this._connecting) {
          return this._handleErrorWhileConnecting(msg);
        }
        const activeQuery = this._getActiveQuery();
        if (!activeQuery) {
          this._handleErrorEvent(msg);
          return;
        }
        this._activeQuery = null;
        if (activeQuery.name) {
          delete this.connection.submittedNamedStatements[activeQuery.name];
        }
        activeQuery.handleError(msg, this.connection);
      }
      _handleRowDescription(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected rowDescription message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleRowDescription(msg);
      }
      _handleDataRow(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected dataRow message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleDataRow(msg);
      }
      _handlePortalSuspended(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected portalSuspended message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handlePortalSuspended(this.connection);
      }
      _handleEmptyQuery(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected emptyQuery message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleEmptyQuery(this.connection);
      }
      _handleCommandComplete(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected commandComplete message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCommandComplete(msg, this.connection);
      }
      _handleParseComplete() {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected parseComplete message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        if (activeQuery.name) {
          this.connection.parsedStatements[activeQuery.name] = activeQuery.text;
          delete this.connection.submittedNamedStatements[activeQuery.name];
        }
      }
      _handleCopyInResponse(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected copyInResponse message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCopyInResponse(this.connection);
      }
      _handleCopyData(msg) {
        const activeQuery = this._getActiveQuery();
        if (activeQuery == null) {
          const error = new Error("Received unexpected copyData message from backend.");
          this._handleErrorEvent(error);
          return;
        }
        activeQuery.handleCopyData(msg, this.connection);
      }
      _handleNotification(msg) {
        this.emit("notification", msg);
      }
      _handleNotice(msg) {
        this.emit("notice", msg);
      }
      getStartupConf() {
        const params = this.connectionParameters;
        const data = {
          user: params.user,
          database: params.database
        };
        const appName = params.application_name || params.fallback_application_name;
        if (appName) {
          data.application_name = appName;
        }
        if (params.replication) {
          data.replication = "" + params.replication;
        }
        if (params.statement_timeout) {
          data.statement_timeout = String(parseInt(params.statement_timeout, 10));
        }
        if (params.lock_timeout) {
          data.lock_timeout = String(parseInt(params.lock_timeout, 10));
        }
        if (params.idle_in_transaction_session_timeout) {
          data.idle_in_transaction_session_timeout = String(parseInt(params.idle_in_transaction_session_timeout, 10));
        }
        if (params.options) {
          data.options = params.options;
        }
        return data;
      }
      cancel(client, query) {
        if (client.activeQuery === query) {
          const con = this.connection;
          if (this.host && this.host.indexOf("/") === 0) {
            con.connect(this.host + "/.s.PGSQL." + this.port);
          } else {
            con.connect(this.port, this.host);
          }
          con.on("connect", function() {
            con.cancel(client.processID, client.secretKey);
          });
        } else if (client._queryQueue.indexOf(query) !== -1) {
          client._queryQueue.splice(client._queryQueue.indexOf(query), 1);
        } else if (client._sentQueryQueue.indexOf(query) !== -1) {
          query.callback = () => {
          };
        }
      }
      setTypeParser(oid, format, parseFn) {
        return this._types.setTypeParser(oid, format, parseFn);
      }
      getTypeParser(oid, format) {
        return this._types.getTypeParser(oid, format);
      }
      // escapeIdentifier and escapeLiteral moved to utility functions & exported
      // on PG
      // re-exported here for backwards compatibility
      escapeIdentifier(str) {
        return utils.escapeIdentifier(str);
      }
      escapeLiteral(str) {
        return utils.escapeLiteral(str);
      }
      _pulseQueryQueue() {
        if (this.pipeline) {
          this._pulsePipelinedQueryQueue();
          return;
        }
        if (this.readyForQuery === true) {
          this._activeQuery = this._queryQueue.shift();
          const activeQuery = this._getActiveQuery();
          if (activeQuery) {
            this.readyForQuery = false;
            this.hasExecuted = true;
            const queryError = activeQuery.submit(this.connection);
            if (queryError) {
              process.nextTick(() => {
                activeQuery.handleError(queryError, this.connection);
                this.readyForQuery = true;
                this._pulseQueryQueue();
              });
            }
          } else if (this.hasExecuted) {
            this._activeQuery = null;
            this.emit("drain");
          }
        }
      }
      _pulsePipelinedQueryQueue() {
        if (!this._connected || !this._queryable) {
          return;
        }
        while (this._queryQueue.length > 0) {
          const query = this._queryQueue.shift();
          this.hasExecuted = true;
          const queryError = query.submit(this.connection);
          if (queryError) {
            process.nextTick(() => {
              query.handleError(queryError, this.connection);
            });
            continue;
          }
          this._sentQueryQueue.push(query);
        }
        if (this.readyForQuery && !this._activeQuery && this._sentQueryQueue.length > 0) {
          this._activeQuery = this._sentQueryQueue.shift();
          this.readyForQuery = false;
        }
        if (!this._activeQuery && this._sentQueryQueue.length === 0 && this._queryQueue.length === 0 && this.hasExecuted) {
          this.emit("drain");
        }
      }
      query(config, values, callback) {
        let query;
        let result;
        if (config == null) {
          throw new TypeError("Client was passed a null or undefined query");
        }
        if (typeof config.submit === "function") {
          result = query = config;
          if (!query.callback) {
            if (typeof values === "function") {
              query.callback = values;
            } else if (callback) {
              query.callback = callback;
            }
          }
        } else {
          query = new Query2(config, values, callback);
          if (!query.callback) {
            result = new this._Promise((resolve, reject) => {
              query.callback = (err, res) => err ? reject(err) : resolve(res);
            }).catch((err) => {
              Error.captureStackTrace(err);
              throw err;
            });
          } else if (typeof query.callback !== "function") {
            throw new TypeError("callback is not a function");
          }
        }
        const readTimeout = config.query_timeout || this.connectionParameters.query_timeout;
        if (readTimeout) {
          const queryCallback = query.callback || (() => {
          });
          const readTimeoutTimer = setTimeout(() => {
            const error = new Error("Query read timeout");
            process.nextTick(() => {
              query.handleError(error, this.connection);
            });
            queryCallback(error);
            query.callback = () => {
            };
            const index = this._queryQueue.indexOf(query);
            if (index > -1) {
              this._queryQueue.splice(index, 1);
            } else if (this.pipeline) {
              this.connection.stream.destroy();
              return;
            }
            this._pulseQueryQueue();
          }, readTimeout);
          query.callback = (err, res) => {
            clearTimeout(readTimeoutTimer);
            queryCallback(err, res);
          };
        }
        if (this.binary && !query.binary) {
          query.binary = true;
        }
        if (query._result && !query._result._types) {
          query._result._types = this._types;
        }
        if (this.pipeline) {
          const portalQuery = typeof config.submit === "function" && !(query instanceof Query2) ? "Custom query classes such as pg-cursor and pg-query-stream are" : query.rows ? "The \`rows\` option is" : null;
          if (portalQuery) {
            process.nextTick(() => {
              query.handleError(new Error(\`\${portalQuery} not supported in pipeline mode\`), this.connection);
            });
            return result;
          }
        }
        if (!this._queryable) {
          process.nextTick(() => {
            query.handleError(new Error("Client has encountered a connection error and is not queryable"), this.connection);
          });
          return result;
        }
        if (this._ending) {
          process.nextTick(() => {
            query.handleError(new Error("Client was closed and is not queryable"), this.connection);
          });
          return result;
        }
        if (this._queryQueue.length > 0 && !this.pipeline) {
          queryQueueLengthDeprecationNotice();
        }
        this._queryQueue.push(query);
        this._pulseQueryQueue();
        return result;
      }
      ref() {
        this.connection.ref();
      }
      unref() {
        this.connection.unref();
      }
      getTransactionStatus() {
        return this._txStatus;
      }
      end(cb) {
        this._ending = true;
        if (!this.connection._connecting || this._ended) {
          if (cb) {
            cb();
            return;
          } else {
            return this._Promise.resolve();
          }
        }
        if (!this._queryable) {
          this.connection.stream.destroy();
        } else if (this.pipeline && (this._getActiveQuery() || this._sentQueryQueue.length > 0 || this._queryQueue.length > 0)) {
          this.once("drain", () => this.connection.end());
        } else if (this._getActiveQuery()) {
          this.connection.stream.destroy();
        } else {
          this.connection.end();
        }
        if (cb) {
          this.connection.once("end", cb);
        } else {
          return new this._Promise((resolve) => {
            this.connection.once("end", resolve);
          });
        }
      }
      get queryQueue() {
        queryQueueDeprecationNotice();
        return this._queryQueue;
      }
    };
    Client2.Query = Query2;
    module2.exports = Client2;
  }
});

// node_modules/pg-pool/index.js
var require_pg_pool = __commonJS({
  "node_modules/pg-pool/index.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events").EventEmitter;
    var NOOP = function() {
    };
    var removeWhere = (list, predicate) => {
      const i = list.findIndex(predicate);
      return i === -1 ? void 0 : list.splice(i, 1)[0];
    };
    var IdleItem = class {
      constructor(client, idleListener, timeoutId) {
        this.client = client;
        this.idleListener = idleListener;
        this.timeoutId = timeoutId;
      }
    };
    var PendingItem = class {
      constructor(callback) {
        this.callback = callback;
      }
    };
    function throwOnDoubleRelease() {
      throw new Error("Release called on client which has already been released to the pool.");
    }
    function promisify(Promise2, callback) {
      if (callback) {
        return { callback, result: void 0 };
      }
      let rej;
      let res;
      const cb = function(err, client) {
        err ? rej(err) : res(client);
      };
      const result = new Promise2(function(resolve, reject) {
        res = resolve;
        rej = reject;
      }).catch((err) => {
        Error.captureStackTrace(err);
        throw err;
      });
      return { callback: cb, result };
    }
    function makeIdleListener(pool2, client) {
      return function idleListener(err) {
        err.client = client;
        client.removeListener("error", idleListener);
        client.on("error", () => {
          pool2.log("additional client error after disconnection due to error", err);
        });
        pool2._remove(client);
        pool2.emit("error", err, client);
      };
    }
    var Pool2 = class extends EventEmitter {
      constructor(options, Client2) {
        super();
        this.options = Object.assign({}, options);
        if (options != null && "password" in options) {
          Object.defineProperty(this.options, "password", {
            configurable: true,
            enumerable: false,
            writable: true,
            value: options.password
          });
        }
        if (options != null && options.ssl && options.ssl.key) {
          Object.defineProperty(this.options.ssl, "key", {
            enumerable: false
          });
        }
        this.options.max = this.options.max || this.options.poolSize || 10;
        this.options.min = this.options.min || 0;
        this.options.maxUses = this.options.maxUses || Infinity;
        this.options.allowExitOnIdle = this.options.allowExitOnIdle || false;
        this.options.maxLifetimeSeconds = this.options.maxLifetimeSeconds || 0;
        this.log = this.options.log || function() {
        };
        this.Client = this.options.Client || Client2 || require_lib2().Client;
        this.Promise = this.options.Promise || global.Promise;
        if (typeof this.options.idleTimeoutMillis === "undefined") {
          this.options.idleTimeoutMillis = 1e4;
        }
        this._clients = [];
        this._idle = [];
        this._expired = /* @__PURE__ */ new WeakSet();
        this._pendingQueue = [];
        this._endCallback = void 0;
        this.ending = false;
        this.ended = false;
      }
      _promiseTry(f) {
        const Promise2 = this.Promise;
        if (typeof Promise2.try === "function") {
          return Promise2.try(f);
        }
        return new Promise2((resolve) => resolve(f()));
      }
      _isFull() {
        return this._clients.length >= this.options.max;
      }
      _isAboveMin() {
        return this._clients.length > this.options.min;
      }
      _pulseQueue() {
        this.log("pulse queue");
        if (this.ended) {
          this.log("pulse queue ended");
          return;
        }
        if (this.ending) {
          this.log("pulse queue on ending");
          if (this._idle.length) {
            this._idle.slice().map((item) => {
              this._remove(item.client);
            });
          }
          if (!this._clients.length) {
            this.ended = true;
            this._endCallback();
          }
          return;
        }
        if (!this._pendingQueue.length) {
          this.log("no queued requests");
          return;
        }
        if (!this._idle.length && this._isFull()) {
          return;
        }
        const pendingItem = this._pendingQueue.shift();
        if (this._idle.length) {
          const idleItem = this._idle.pop();
          clearTimeout(idleItem.timeoutId);
          const client = idleItem.client;
          client.ref && client.ref();
          const idleListener = idleItem.idleListener;
          return this._acquireClient(client, pendingItem, idleListener, false);
        }
        if (!this._isFull()) {
          return this.newClient(pendingItem);
        }
        throw new Error("unexpected condition");
      }
      _remove(client, callback) {
        const removed = removeWhere(this._idle, (item) => item.client === client);
        if (removed !== void 0) {
          clearTimeout(removed.timeoutId);
        }
        this._clients = this._clients.filter((c) => c !== client);
        const context = this;
        client.end(() => {
          context.emit("remove", client);
          if (typeof callback === "function") {
            callback();
          }
        });
      }
      connect(cb) {
        if (this.ending) {
          const err = new Error("Cannot use a pool after calling end on the pool");
          return cb ? cb(err) : this.Promise.reject(err);
        }
        const response = promisify(this.Promise, cb);
        const result = response.result;
        if (this._isFull() || this._idle.length) {
          if (this._idle.length) {
            process.nextTick(() => this._pulseQueue());
          }
          if (!this.options.connectionTimeoutMillis) {
            this._pendingQueue.push(new PendingItem(response.callback));
            return result;
          }
          const queueCallback = (err, res, done) => {
            clearTimeout(tid);
            response.callback(err, res, done);
          };
          const pendingItem = new PendingItem(queueCallback);
          const tid = setTimeout(() => {
            removeWhere(this._pendingQueue, (i) => i.callback === queueCallback);
            pendingItem.timedOut = true;
            response.callback(new Error("timeout exceeded when trying to connect"));
          }, this.options.connectionTimeoutMillis);
          if (tid.unref) {
            tid.unref();
          }
          this._pendingQueue.push(pendingItem);
          return result;
        }
        this.newClient(new PendingItem(response.callback));
        return result;
      }
      newClient(pendingItem) {
        const client = new this.Client(this.options);
        this._clients.push(client);
        const idleListener = makeIdleListener(this, client);
        this.log("checking client timeout");
        let tid;
        let timeoutHit = false;
        if (this.options.connectionTimeoutMillis) {
          tid = setTimeout(() => {
            if (client.connection) {
              this.log("ending client due to timeout");
              timeoutHit = true;
              client.connection.stream.destroy();
            } else if (!client.isConnected()) {
              this.log("ending client due to timeout");
              timeoutHit = true;
              client.end();
            }
          }, this.options.connectionTimeoutMillis);
        }
        this.log("connecting new client");
        client.connect((err) => {
          if (tid) {
            clearTimeout(tid);
          }
          client.on("error", idleListener);
          if (err) {
            this.log("client failed to connect", err);
            this._clients = this._clients.filter((c) => c !== client);
            if (timeoutHit) {
              err = new Error("Connection terminated due to connection timeout", { cause: err });
            }
            this._pulseQueue();
            if (!pendingItem.timedOut) {
              pendingItem.callback(err, void 0, NOOP);
            }
          } else {
            this.log("new client connected");
            if (this.options.onConnect) {
              this._promiseTry(() => this.options.onConnect(client)).then(
                () => {
                  this._afterConnect(client, pendingItem, idleListener);
                },
                (hookErr) => {
                  this._clients = this._clients.filter((c) => c !== client);
                  client.end(() => {
                    this._pulseQueue();
                    if (!pendingItem.timedOut) {
                      pendingItem.callback(hookErr, void 0, NOOP);
                    }
                  });
                }
              );
              return;
            }
            return this._afterConnect(client, pendingItem, idleListener);
          }
        });
      }
      _afterConnect(client, pendingItem, idleListener) {
        if (this.options.maxLifetimeSeconds !== 0) {
          const maxLifetimeTimeout = setTimeout(() => {
            this.log("ending client due to expired lifetime");
            this._expired.add(client);
            const idleIndex = this._idle.findIndex((idleItem) => idleItem.client === client);
            if (idleIndex !== -1) {
              this._acquireClient(
                client,
                new PendingItem((err, client2, clientRelease) => clientRelease()),
                idleListener,
                false
              );
            }
          }, this.options.maxLifetimeSeconds * 1e3);
          maxLifetimeTimeout.unref();
          client.once("end", () => clearTimeout(maxLifetimeTimeout));
        }
        return this._acquireClient(client, pendingItem, idleListener, true);
      }
      // acquire a client for a pending work item
      _acquireClient(client, pendingItem, idleListener, isNew) {
        if (isNew) {
          this.emit("connect", client);
        }
        this.emit("acquire", client);
        client.release = this._releaseOnce(client, idleListener);
        client.removeListener("error", idleListener);
        if (!pendingItem.timedOut) {
          if (isNew && this.options.verify) {
            this.options.verify(client, (err) => {
              if (err) {
                client.release(err);
                return pendingItem.callback(err, void 0, NOOP);
              }
              pendingItem.callback(void 0, client, client.release);
            });
          } else {
            pendingItem.callback(void 0, client, client.release);
          }
        } else {
          if (isNew && this.options.verify) {
            this.options.verify(client, client.release);
          } else {
            client.release();
          }
        }
      }
      // returns a function that wraps _release and throws if called more than once
      _releaseOnce(client, idleListener) {
        let released = false;
        return (err) => {
          if (released) {
            throwOnDoubleRelease();
          }
          released = true;
          this._release(client, idleListener, err);
        };
      }
      // release a client back to the poll, include an error
      // to remove it from the pool
      _release(client, idleListener, err) {
        client.on("error", idleListener);
        client._poolUseCount = (client._poolUseCount || 0) + 1;
        this.emit("release", err, client);
        if (err || this.ending || !client._queryable || client._ending || client._poolUseCount >= this.options.maxUses) {
          if (client._poolUseCount >= this.options.maxUses) {
            this.log("remove expended client");
          }
          return this._remove(client, this._pulseQueue.bind(this));
        }
        const isExpired = this._expired.has(client);
        if (isExpired) {
          this.log("remove expired client");
          this._expired.delete(client);
          return this._remove(client, this._pulseQueue.bind(this));
        }
        let tid;
        if (this.options.idleTimeoutMillis && this._isAboveMin()) {
          tid = setTimeout(() => {
            if (this._isAboveMin()) {
              this.log("remove idle client");
              this._remove(client, this._pulseQueue.bind(this));
            }
          }, this.options.idleTimeoutMillis);
          if (this.options.allowExitOnIdle) {
            tid.unref();
          }
        }
        if (this.options.allowExitOnIdle) {
          client.unref();
        }
        this._idle.push(new IdleItem(client, idleListener, tid));
        this._pulseQueue();
      }
      query(text, values, cb) {
        if (typeof text === "function") {
          const response2 = promisify(this.Promise, text);
          setImmediate(function() {
            return response2.callback(new Error("Passing a function as the first parameter to pool.query is not supported"));
          });
          return response2.result;
        }
        if (typeof values === "function") {
          cb = values;
          values = void 0;
        }
        const response = promisify(this.Promise, cb);
        cb = response.callback;
        this.connect((err, client) => {
          if (err) {
            return cb(err);
          }
          let clientReleased = false;
          const onError = (err2) => {
            if (clientReleased) {
              return;
            }
            clientReleased = true;
            client.release(err2);
            cb(err2);
          };
          client.once("error", onError);
          this.log("dispatching query");
          try {
            client.query(text, values, (err2, res) => {
              this.log("query dispatched");
              client.removeListener("error", onError);
              if (clientReleased) {
                return;
              }
              clientReleased = true;
              client.release(err2);
              if (err2) {
                return cb(err2);
              }
              return cb(void 0, res);
            });
          } catch (err2) {
            client.release(err2);
            return cb(err2);
          }
        });
        return response.result;
      }
      end(cb) {
        this.log("ending");
        if (this.ending) {
          const err = new Error("Called end on pool more than once");
          return cb ? cb(err) : this.Promise.reject(err);
        }
        this.ending = true;
        const promised = promisify(this.Promise, cb);
        this._endCallback = promised.callback;
        this._pulseQueue();
        return promised.result;
      }
      get waitingCount() {
        return this._pendingQueue.length;
      }
      get idleCount() {
        return this._idle.length;
      }
      get expiredCount() {
        return this._clients.reduce((acc, client) => acc + (this._expired.has(client) ? 1 : 0), 0);
      }
      get totalCount() {
        return this._clients.length;
      }
    };
    module2.exports = Pool2;
  }
});

// node_modules/pg/lib/native/query.js
var require_query2 = __commonJS({
  "node_modules/pg/lib/native/query.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events").EventEmitter;
    var util = require("util");
    var utils = require_utils();
    var NativeQuery = module2.exports = function(config, values, callback) {
      EventEmitter.call(this);
      config = utils.normalizeQueryConfig(config, values, callback);
      this.text = config.text;
      this.values = config.values;
      this.name = config.name;
      this.queryMode = config.queryMode;
      this.callback = config.callback;
      this.state = "new";
      this._arrayMode = config.rowMode === "array";
      this._emitRowEvents = false;
      this.on(
        "newListener",
        function(event) {
          if (event === "row") this._emitRowEvents = true;
        }.bind(this)
      );
    };
    util.inherits(NativeQuery, EventEmitter);
    var errorFieldMap = {
      sqlState: "code",
      statementPosition: "position",
      messagePrimary: "message",
      messageDetail: "detail",
      messageHint: "hint",
      context: "where",
      schemaName: "schema",
      tableName: "table",
      columnName: "column",
      dataTypeName: "dataType",
      constraintName: "constraint",
      sourceFile: "file",
      sourceLine: "line",
      sourceFunction: "routine"
    };
    NativeQuery.prototype.handleError = function(err) {
      const fields = this.native && this.native.pq.resultErrorFields();
      if (fields) {
        for (const key in fields) {
          const normalizedFieldName = errorFieldMap[key] || key;
          err[normalizedFieldName] = fields[key];
        }
      }
      if (this.callback) {
        this.callback(err);
      } else {
        this.emit("error", err);
      }
      this.state = "error";
    };
    NativeQuery.prototype.then = function(onSuccess, onFailure) {
      return this._getPromise().then(onSuccess, onFailure);
    };
    NativeQuery.prototype.catch = function(callback) {
      return this._getPromise().catch(callback);
    };
    NativeQuery.prototype._getPromise = function() {
      if (this._promise) return this._promise;
      this._promise = new Promise(
        function(resolve, reject) {
          this._once("end", resolve);
          this._once("error", reject);
        }.bind(this)
      );
      return this._promise;
    };
    NativeQuery.prototype.submit = function(client) {
      this.state = "running";
      const self = this;
      this.native = client.native;
      client.native.arrayMode = this._arrayMode;
      let after = function(err, rows, results) {
        client.native.arrayMode = false;
        setImmediate(function() {
          self.emit("_done");
        });
        if (err) {
          return self.handleError(err);
        }
        if (self._emitRowEvents) {
          if (results.length > 1) {
            rows.forEach((rowOfRows, i) => {
              rowOfRows.forEach((row) => {
                self.emit("row", row, results[i]);
              });
            });
          } else {
            rows.forEach(function(row) {
              self.emit("row", row, results);
            });
          }
        }
        self.state = "end";
        self.emit("end", results);
        if (self.callback) {
          self.callback(null, results);
        }
      };
      if (process.domain) {
        after = process.domain.bind(after);
      }
      if (this.name) {
        if (this.name.length > 63) {
          console.error("Warning! Postgres only supports 63 characters for query names.");
          console.error("You supplied %s (%s)", this.name, this.name.length);
          console.error("This can cause conflicts and silent errors executing queries");
        }
        const values = (this.values || []).map(utils.prepareValue);
        if (client.namedQueries[this.name] !== void 0) {
          if (this.text && client.namedQueries[this.name] !== this.text) {
            const err = new Error(\`Prepared statements must be unique - '\${this.name}' was used for a different statement\`);
            return after(err);
          }
          return client.native.execute(this.name, values, after);
        }
        return client.native.prepare(this.name, this.text, values.length, function(err) {
          if (err) return after(err);
          client.namedQueries[self.name] = self.text;
          return self.native.execute(self.name, values, after);
        });
      } else if (this.values) {
        if (!Array.isArray(this.values)) {
          const err = new Error("Query values must be an array");
          return after(err);
        }
        const vals = this.values.map(utils.prepareValue);
        client.native.query(this.text, vals, after);
      } else if (this.queryMode === "extended") {
        client.native.query(this.text, [], after);
      } else {
        client.native.query(this.text, after);
      }
    };
  }
});

// node_modules/pg/lib/native/client.js
var require_client2 = __commonJS({
  "node_modules/pg/lib/native/client.js"(exports2, module2) {
    var nodeUtils = require("util");
    var Native;
    try {
      Native = require("pg-native");
    } catch (e) {
      throw e;
    }
    var TypeOverrides2 = require_type_overrides();
    var EventEmitter = require("events").EventEmitter;
    var util = require("util");
    var ConnectionParameters = require_connection_parameters();
    var NativeQuery = require_query2();
    var queryQueueLengthDeprecationNotice = nodeUtils.deprecate(
      () => {
      },
      "Calling client.query() when the client is already executing a query is deprecated and will be removed in pg@9.0. Use async/await or an external async flow control mechanism instead."
    );
    var Client2 = module2.exports = function(config) {
      EventEmitter.call(this);
      config = config || {};
      this._Promise = config.Promise || global.Promise;
      this._types = new TypeOverrides2(config.types);
      this.native = new Native({
        types: this._types
      });
      this._queryQueue = [];
      this._ending = false;
      this._connecting = false;
      this._connected = false;
      this._queryable = true;
      this.pipeline = Boolean(config.pipeline);
      this._pipelineInFlight = false;
      const cp = this.connectionParameters = new ConnectionParameters(config);
      if (config.nativeConnectionString) cp.nativeConnectionString = config.nativeConnectionString;
      this.user = cp.user;
      Object.defineProperty(this, "password", {
        configurable: true,
        enumerable: false,
        writable: true,
        value: cp.password
      });
      this.database = cp.database;
      this.host = cp.host;
      this.port = cp.port;
      this.namedQueries = {};
    };
    Client2.Query = NativeQuery;
    util.inherits(Client2, EventEmitter);
    Client2.prototype._errorAllQueries = function(err) {
      const enqueueError = (query) => {
        process.nextTick(() => {
          query.native = this.native;
          query.handleError(err);
        });
      };
      if (this._hasActiveQuery()) {
        enqueueError(this._activeQuery);
        this._activeQuery = null;
      }
      this._queryQueue.forEach(enqueueError);
      this._queryQueue.length = 0;
    };
    Client2.prototype._connect = function(cb) {
      const self = this;
      if (this._connecting) {
        process.nextTick(() => cb(new Error("Client has already been connected. You cannot reuse a client.")));
        return;
      }
      this._connecting = true;
      this.connectionParameters.getLibpqConnectionString(function(err, conString) {
        if (self.connectionParameters.nativeConnectionString) conString = self.connectionParameters.nativeConnectionString;
        if (err) return cb(err);
        self.native.connect(conString, function(err2) {
          if (err2) {
            self.native.end();
            return cb(err2);
          }
          self._connected = true;
          self.native.on("error", function(err3) {
            self._queryable = false;
            self._errorAllQueries(err3);
            self.emit("error", err3);
          });
          self.native.on("notification", function(msg) {
            self.emit("notification", {
              channel: msg.relname,
              payload: msg.extra
            });
          });
          self.emit("connect");
          self._pulseQueryQueue(true);
          cb(null, this);
        });
      });
    };
    Client2.prototype.connect = function(callback) {
      if (callback) {
        this._connect(callback);
        return;
      }
      return new this._Promise((resolve, reject) => {
        this._connect((error) => {
          if (error) {
            reject(error);
          } else {
            resolve(this);
          }
        });
      });
    };
    Client2.prototype.query = function(config, values, callback) {
      let query;
      let result;
      let readTimeout;
      let readTimeoutTimer;
      let queryCallback;
      if (config === null || config === void 0) {
        throw new TypeError("Client was passed a null or undefined query");
      } else if (typeof config.submit === "function") {
        readTimeout = config.query_timeout || this.connectionParameters.query_timeout;
        result = query = config;
        if (typeof values === "function") {
          config.callback = values;
        }
      } else {
        readTimeout = config.query_timeout || this.connectionParameters.query_timeout;
        query = new NativeQuery(config, values, callback);
        if (!query.callback) {
          let resolveOut, rejectOut;
          result = new this._Promise((resolve, reject) => {
            resolveOut = resolve;
            rejectOut = reject;
          }).catch((err) => {
            Error.captureStackTrace(err);
            throw err;
          });
          query.callback = (err, res) => err ? rejectOut(err) : resolveOut(res);
        }
      }
      if (readTimeout) {
        queryCallback = query.callback || (() => {
        });
        readTimeoutTimer = setTimeout(() => {
          const error = new Error("Query read timeout");
          process.nextTick(() => {
            query.handleError(error, this.connection);
          });
          queryCallback(error);
          query.callback = () => {
          };
          const index = this._queryQueue.indexOf(query);
          if (index > -1) {
            this._queryQueue.splice(index, 1);
          }
          this._pulseQueryQueue();
        }, readTimeout);
        query.callback = (err, res) => {
          clearTimeout(readTimeoutTimer);
          queryCallback(err, res);
        };
      }
      if (!this._queryable) {
        query.native = this.native;
        process.nextTick(() => {
          query.handleError(new Error("Client has encountered a connection error and is not queryable"));
        });
        return result;
      }
      if (this._ending) {
        query.native = this.native;
        process.nextTick(() => {
          query.handleError(new Error("Client was closed and is not queryable"));
        });
        return result;
      }
      if (this._queryQueue.length > 0 && !this.pipeline) {
        queryQueueLengthDeprecationNotice();
      }
      this._queryQueue.push(query);
      this._pulseQueryQueue();
      return result;
    };
    Client2.prototype.end = function(cb) {
      const self = this;
      this._ending = true;
      if (this._connecting && !this._connected) {
        this.once("connect", () => {
          this.end(() => {
          });
        });
      }
      let result;
      if (!cb) {
        result = new this._Promise(function(resolve, reject) {
          cb = (err) => err ? reject(err) : resolve();
        });
      }
      const doEnd = function() {
        self.native.end(function() {
          self._connected = false;
          self._errorAllQueries(new Error("Connection terminated"));
          process.nextTick(() => {
            self.emit("end");
            if (cb) cb();
          });
        });
      };
      if (this.pipeline && (this._pipelineInFlight || this._queryQueue.length > 0)) {
        this.once("drain", doEnd);
      } else {
        doEnd();
      }
      return result;
    };
    Client2.prototype._hasActiveQuery = function() {
      return this._activeQuery && this._activeQuery.state !== "error" && this._activeQuery.state !== "end";
    };
    Client2.prototype._pulseQueryQueue = function(initialConnection) {
      if (!this._connected) {
        return;
      }
      if (this.pipeline && !initialConnection) {
        return this._pulsePipelinedQueryQueue();
      }
      if (this._hasActiveQuery()) {
        return;
      }
      const query = this._queryQueue.shift();
      if (!query) {
        if (!initialConnection) {
          this.emit("drain");
        }
        return;
      }
      this._activeQuery = query;
      query.submit(this);
      const self = this;
      query.once("_done", function() {
        self._pulseQueryQueue();
      });
    };
    Client2.prototype._pulsePipelinedQueryQueue = function() {
      if (!this._connected || this._pipelineInFlight) {
        return;
      }
      if (this._queryQueue.length === 0) {
        if (this.hasExecuted) {
          this.emit("drain");
        }
        return;
      }
      this._pipelineInFlight = true;
      const self = this;
      const queries = [];
      const nativeQueries = [];
      const utils = require_utils();
      while (this._queryQueue.length > 0) {
        const query = this._queryQueue.shift();
        this.hasExecuted = true;
        nativeQueries.push(query);
        const values = query.values ? query.values.map(utils.prepareValue) : null;
        const pipelineEntry = { text: query.text, name: query.name, arrayMode: query._arrayMode };
        if (values) {
          pipelineEntry.values = values;
        }
        if (query.name && this.namedQueries[query.name]) {
          pipelineEntry._alreadyPrepared = true;
        }
        queries.push(pipelineEntry);
      }
      this.native.pipeline(queries, function(err, results) {
        self._pipelineInFlight = false;
        if (err) {
          self._connected = false;
          self._queryable = false;
          for (let i = 0; i < nativeQueries.length; i++) {
            const q = nativeQueries[i];
            q.native = self.native;
            q.handleError(err);
          }
          self._errorAllQueries(err);
          self.emit("error", err);
          self.emit("end");
          return;
        }
        for (let i = 0; i < nativeQueries.length; i++) {
          const q = nativeQueries[i];
          const r = results[i];
          q.native = self.native;
          if (r.err) {
            q.handleError(r.err);
          } else {
            if (q.name) {
              self.namedQueries[q.name] = q.text;
            }
            q.state = "end";
            q.emit("end", r.result);
            if (q.callback) {
              q.callback(null, r.result);
            }
          }
          setImmediate(function() {
            q.emit("_done");
          });
        }
        self._pulsePipelinedQueryQueue();
      });
    };
    Client2.prototype.cancel = function(query) {
      if (this._activeQuery === query) {
        this.native.cancel(function() {
        });
      } else if (this._queryQueue.indexOf(query) !== -1) {
        this._queryQueue.splice(this._queryQueue.indexOf(query), 1);
      }
    };
    Client2.prototype.ref = function() {
    };
    Client2.prototype.unref = function() {
    };
    Client2.prototype.setTypeParser = function(oid, format, parseFn) {
      return this._types.setTypeParser(oid, format, parseFn);
    };
    Client2.prototype.getTypeParser = function(oid, format) {
      return this._types.getTypeParser(oid, format);
    };
    Client2.prototype.isConnected = function() {
      return this._connected;
    };
    Client2.prototype.getTransactionStatus = function() {
      return this.native.getTransactionStatus();
    };
  }
});

// node_modules/pg/lib/native/index.js
var require_native = __commonJS({
  "node_modules/pg/lib/native/index.js"(exports2, module2) {
    "use strict";
    module2.exports = require_client2();
  }
});

// node_modules/pg/lib/index.js
var require_lib2 = __commonJS({
  "node_modules/pg/lib/index.js"(exports2, module2) {
    "use strict";
    var Client2 = require_client();
    var defaults2 = require_defaults();
    var Connection2 = require_connection();
    var Result2 = require_result();
    var utils = require_utils();
    var Pool2 = require_pg_pool();
    var TypeOverrides2 = require_type_overrides();
    var { DatabaseError: DatabaseError2 } = require_dist();
    var { escapeIdentifier: escapeIdentifier2, escapeLiteral: escapeLiteral2 } = require_utils();
    var poolFactory = (Client3) => {
      return class BoundPool extends Pool2 {
        constructor(options) {
          super(options, Client3);
        }
      };
    };
    var PG = function(clientConstructor2) {
      this.defaults = defaults2;
      this.Client = clientConstructor2;
      this.Query = this.Client.Query;
      this.Pool = poolFactory(this.Client);
      this._pools = [];
      this.Connection = Connection2;
      this.types = require_pg_types();
      this.DatabaseError = DatabaseError2;
      this.TypeOverrides = TypeOverrides2;
      this.escapeIdentifier = escapeIdentifier2;
      this.escapeLiteral = escapeLiteral2;
      this.Result = Result2;
      this.utils = utils;
    };
    var clientConstructor = Client2;
    var forceNative = false;
    try {
      forceNative = !!process.env.NODE_PG_FORCE_NATIVE;
    } catch {
    }
    if (forceNative) {
      clientConstructor = require_native();
    }
    module2.exports = new PG(clientConstructor);
    Object.defineProperty(module2.exports, "native", {
      configurable: true,
      enumerable: false,
      get() {
        let native = null;
        try {
          native = new PG(require_native());
        } catch (err) {
          if (err.code !== "MODULE_NOT_FOUND") {
            throw err;
          }
        }
        Object.defineProperty(module2.exports, "native", {
          value: native
        });
        return native;
      }
    });
  }
});

// server/postgresWorker.ts
var import_node_worker_threads = require("node:worker_threads");

// node_modules/pg/esm/index.mjs
var import_lib = __toESM(require_lib2(), 1);
var Client = import_lib.default.Client;
var Pool = import_lib.default.Pool;
var Connection = import_lib.default.Connection;
var types = import_lib.default.types;
var Query = import_lib.default.Query;
var DatabaseError = import_lib.default.DatabaseError;
var escapeIdentifier = import_lib.default.escapeIdentifier;
var escapeLiteral = import_lib.default.escapeLiteral;
var Result = import_lib.default.Result;
var TypeOverrides = import_lib.default.TypeOverrides;
var defaults = import_lib.default.defaults;
var esm_default = import_lib.default;

// server/postgresWorker.ts
esm_default.types.setTypeParser(1700, (val) => val === null ? null : parseFloat(val));
var ctrl = new Int32Array(import_node_worker_threads.workerData.sab, 0, 4);
var dataBuf = new Uint8Array(import_node_worker_threads.workerData.sab, 16);
var decoder = new TextDecoder();
var encoder = new TextEncoder();
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
var cleanUrl = import_node_worker_threads.workerData.databaseUrl;
try {
  const parsed = new URL(import_node_worker_threads.workerData.databaseUrl);
  parsed.searchParams.delete("sslmode");
  cleanUrl = parsed.toString();
} catch {
}
var pool = new esm_default.Pool({
  connectionString: cleanUrl,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 3e4,
  connectionTimeoutMillis: 15e3
});
var txClient = null;
import_node_worker_threads.parentPort?.on("message", async (cmd) => {
  if (cmd === "query") {
    try {
      const len = ctrl[1];
      const text = decoder.decode(dataBuf.subarray(0, len));
      const req = JSON.parse(text);
      const upperSql = String(req.sql || "").trim().toUpperCase();
      let result;
      if (upperSql === "BEGIN" || upperSql === "BEGIN IMMEDIATE") {
        if (!txClient) {
          txClient = await pool.connect();
        }
        result = await txClient.query("BEGIN");
      } else if (upperSql === "COMMIT" || upperSql === "ROLLBACK") {
        if (txClient) {
          try {
            result = await txClient.query(upperSql);
          } finally {
            txClient.release();
            txClient = null;
          }
        } else {
          result = { rows: [], rowCount: 0 };
        }
      } else if (txClient) {
        result = await txClient.query(req.sql, req.params);
      } else {
        result = await pool.query(req.sql, req.params);
      }
      const resPayload = JSON.stringify({
        rows: result.rows || [],
        rowCount: result.rowCount || 0
      });
      const resBytes = encoder.encode(resPayload);
      dataBuf.set(resBytes);
      ctrl[1] = resBytes.length;
      Atomics.store(ctrl, 0, 2);
    } catch (err) {
      const errBytes = encoder.encode(err?.message || String(err));
      dataBuf.set(errBytes);
      ctrl[1] = errBytes.length;
      Atomics.store(ctrl, 0, 3);
    } finally {
      Atomics.notify(ctrl, 0, 1);
    }
  } else if (cmd === "ping") {
    try {
      await pool.query("SELECT 1");
      Atomics.store(ctrl, 0, 2);
    } catch (err) {
      const errBytes = encoder.encode(err?.message || String(err));
      dataBuf.set(errBytes);
      ctrl[1] = errBytes.length;
      Atomics.store(ctrl, 0, 3);
    } finally {
      Atomics.notify(ctrl, 0, 1);
    }
  }
});
`;

// server/db.ts
function getDatabaseUrl() {
  return (process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "").trim();
}
function isProductionEnv() {
  return process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL) || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
}
var DATABASE_URL = getDatabaseUrl();
var DATA_DIR = path2.resolve(process.cwd(), "data");
var DB_PATH = path2.resolve(
  process.env.CRAFT_COMFORT_DB_PATH || path2.join(DATA_DIR, "craft_comfort.db")
);
var BACKUPS_DIR = path2.resolve(
  process.env.CRAFT_COMFORT_BACKUPS_DIR || path2.join(path2.dirname(DB_PATH), "backups")
);
function toPostgresSql(sql) {
  const pgSql = sql.replace(/\bCOLLATE\s+NOCASE\b/gi, "");
  let paramIdx = 0;
  let inString = false;
  let result = "";
  for (let i = 0; i < pgSql.length; i++) {
    const char = pgSql[i];
    if (char === "'") {
      if (inString && pgSql[i + 1] === "'") {
        result += "''";
        i++;
        continue;
      }
      inString = !inString;
      result += char;
    } else if (char === "?" && !inString) {
      paramIdx++;
      result += `$${paramIdx}`;
    } else {
      result += char;
    }
  }
  return result;
}
var PostgresSyncBridge = class {
  worker;
  sab;
  ctrl;
  dataBuf;
  encoder = new TextEncoder();
  decoder = new TextDecoder();
  constructor(databaseUrl) {
    this.sab = new SharedArrayBuffer(16 * 1024 * 1024);
    this.ctrl = new Int32Array(this.sab, 0, 4);
    this.dataBuf = new Uint8Array(this.sab, 16);
    this.worker = new Worker(POSTGRES_WORKER_CODE, {
      eval: true,
      workerData: { sab: this.sab, databaseUrl }
    });
    this.worker.unref();
  }
  execute(sql, params = []) {
    const pgSql = toPostgresSql(sql);
    const reqBytes = this.encoder.encode(JSON.stringify({ sql: pgSql, params }));
    this.dataBuf.set(reqBytes);
    this.ctrl[1] = reqBytes.length;
    Atomics.store(this.ctrl, 0, 1);
    this.worker.postMessage("query");
    const waitRes = Atomics.wait(this.ctrl, 0, 1, 3e4);
    if (waitRes === "timed-out") {
      throw new Error("[Supabase Postgres Timeout] Database query timed out after 30 seconds.");
    }
    const status = Atomics.load(this.ctrl, 0);
    const len = this.ctrl[1];
    const text = this.decoder.decode(this.dataBuf.subarray(0, len));
    if (status === 3) {
      throw new Error(`[Supabase Postgres Error] ${text}`);
    }
    return JSON.parse(text);
  }
  ping() {
    Atomics.store(this.ctrl, 0, 1);
    this.worker.postMessage("ping");
    const waitRes = Atomics.wait(this.ctrl, 0, 1, 15e3);
    if (waitRes === "timed-out") {
      throw new Error("[Supabase Postgres Timeout] Database ping timed out after 15 seconds.");
    }
    const status = Atomics.load(this.ctrl, 0);
    if (status === 3) {
      const len = this.ctrl[1];
      const text = this.decoder.decode(this.dataBuf.subarray(0, len));
      throw new Error(`[Supabase Postgres Error] ${text}`);
    }
    return status === 2;
  }
  prepare(sql) {
    const trimmed = sql.trim();
    if (trimmed.toUpperCase() === "BEGIN" || trimmed.toUpperCase() === "BEGIN IMMEDIATE") {
      return {
        all: () => {
          this.execute("BEGIN");
          return [];
        },
        get: () => {
          this.execute("BEGIN");
          return void 0;
        },
        run: () => {
          this.execute("BEGIN");
          return { changes: 0 };
        }
      };
    }
    if (trimmed.toUpperCase() === "COMMIT") {
      return {
        all: () => {
          this.execute("COMMIT");
          return [];
        },
        get: () => {
          this.execute("COMMIT");
          return void 0;
        },
        run: () => {
          this.execute("COMMIT");
          return { changes: 0 };
        }
      };
    }
    if (trimmed.toUpperCase() === "ROLLBACK") {
      return {
        all: () => {
          this.execute("ROLLBACK");
          return [];
        },
        get: () => {
          this.execute("ROLLBACK");
          return void 0;
        },
        run: () => {
          this.execute("ROLLBACK");
          return { changes: 0 };
        }
      };
    }
    return {
      all: (...params) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return res.rows;
      },
      get: (...params) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return res.rows[0] || void 0;
      },
      run: (...params) => {
        const flattened = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
        const res = this.execute(sql, flattened);
        return { changes: res.rowCount, lastInsertRowid: 0 };
      }
    };
  }
  exec(sql) {
    const statements = sql.split(";").map((s) => s.trim()).filter((s) => s.length > 0);
    for (const stmt of statements) {
      const upper = stmt.toUpperCase();
      if (upper.startsWith("PRAGMA ")) continue;
      if (upper === "BEGIN IMMEDIATE") {
        this.execute("BEGIN");
      } else {
        this.execute(stmt);
      }
    }
  }
  close() {
    this.worker.terminate();
  }
};
var activeDb = null;
var activeEngine = "none";
function initDb() {
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    try {
      const pgBridge = new PostgresSyncBridge(dbUrl);
      activeEngine = "postgresql";
      return pgBridge;
    } catch (err) {
      console.error("[Craft Comfort DB] Failed to initialize Supabase PostgreSQL bridge:", err?.message || err);
      throw err;
    }
  }
  if (isProductionEnv()) {
    activeEngine = "none";
    throw new Error(
      "[Craft Comfort Production Security] Production database is not configured. DATABASE_URL environment variable (Supabase PostgreSQL Transaction Pooler) is required in production. Ephemeral SQLite fallback in /tmp is strictly disabled to protect business records and financial data from data loss."
    );
  }
  for (const dir of [path2.dirname(DB_PATH), BACKUPS_DIR]) {
    if (!fs2.existsSync(dir)) {
      try {
        fs2.mkdirSync(dir, { recursive: true });
      } catch {
      }
    }
  }
  const sqliteConn = new DatabaseSync(DB_PATH);
  sqliteConn.exec("PRAGMA journal_mode = WAL;");
  sqliteConn.exec("PRAGMA foreign_keys = ON;");
  sqliteConn.exec("PRAGMA busy_timeout = 5000;");
  activeEngine = "sqlite";
  return sqliteConn;
}
function getDb() {
  if (!activeDb) {
    activeDb = initDb();
  }
  return activeDb;
}
function closeDb() {
  if (activeDb) {
    try {
      activeDb.close?.();
    } catch {
    }
    activeDb = null;
    activeEngine = "none";
  }
}
function getDatabaseHealth() {
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    try {
      const db = getDb();
      if (db instanceof PostgresSyncBridge) {
        db.ping();
        return { connected: true, engine: "postgresql" };
      }
      return { connected: true, engine: "postgresql" };
    } catch (err) {
      return { connected: false, engine: "postgresql", error: err?.message || String(err) };
    }
  }
  if (isProductionEnv()) {
    return {
      connected: false,
      engine: "postgresql",
      error: "DATABASE_URL is not configured in Vercel project environment variables."
    };
  }
  return { connected: true, engine: "sqlite" };
}
async function createNativeSnapshot(destPath) {
  if (activeEngine === "sqlite") {
    await backup(getDb(), destPath);
    return;
  }
  console.log("[Craft Comfort DB] Snapshot requested on PostgreSQL. Managed by Supabase automated WAL archiving.");
}
function replaceDatabaseWithFile(verifiedSourcePath) {
  if (activeEngine !== "sqlite") {
    throw new Error("replaceDatabaseWithFile is only applicable to local SQLite storage.");
  }
  closeDb();
  for (const suffix of ["", "-wal", "-shm"]) {
    const target = `${DB_PATH}${suffix}`;
    if (suffix !== "" && fs2.existsSync(target)) {
      fs2.unlinkSync(target);
    }
  }
  fs2.copyFileSync(verifiedSourcePath, DB_PATH);
  activeDb = initDb();
}
function runInTransaction(fn) {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
    }
    throw err;
  }
}
function getCurrentFinancialYearCode() {
  const now = /* @__PURE__ */ new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}
function formatSequenceNumber(docType, seq, prefix, financialYear = getCurrentFinancialYearCode(), padding = 3, formatPattern = "{PREFIX}{NUM}") {
  const padded = String(seq).padStart(padding, "0");
  const pattern = formatPattern || "{PREFIX}{NUM}";
  if (pattern.includes("{NUM}") || pattern.includes("{FY}") || pattern.includes("{PREFIX}")) {
    return pattern.replace(/\{PREFIX\}/g, prefix).replace(/\{FY\}/g, financialYear).replace(/\{NUM\}/g, padded);
  }
  if (docType === "invoice") {
    const paddedInv = String(seq).padStart(Math.max(2, padding), "0");
    return `${paddedInv}${prefix}`;
  }
  return `${prefix}${padded}`;
}
function getNextAvailableDocumentNumber(docType) {
  const db = getDb();
  const row = db.prepare(
    "SELECT prefix, next_number, financial_year, padding, format_pattern FROM document_sequences WHERE doc_type = ?"
  ).get(docType);
  const fy = row?.financial_year || getCurrentFinancialYearCode();
  const padding = row?.padding || (docType === "invoice" ? 2 : 3);
  const prefix = row?.prefix ?? (docType === "quotation" ? `CC ${fy}/` : docType === "invoice" ? `/CC/20${fy}` : docType === "amc" ? `CC-AMC-${fy}/` : docType === "service_ticket" ? `SVC-${fy}-` : docType === "credit_note" ? `CN-${fy}-` : docType === "debit_note" ? `DN-${fy}-` : "ITEM-");
  const pattern = row?.format_pattern || (docType === "invoice" ? "{NUM}{PREFIX}" : "{PREFIX}{NUM}");
  let seq = row?.next_number ?? 1;
  const checkExists = (candidate) => {
    if (docType === "quotation" || docType === "invoice" || docType === "amc") {
      return Boolean(
        db.prepare("SELECT 1 FROM documents WHERE document_type = ? AND document_number = ?").get(docType, candidate)
      );
    }
    if (docType === "service_ticket") {
      return Boolean(
        db.prepare("SELECT 1 FROM service_tickets WHERE ticket_number = ?").get(candidate)
      );
    }
    if (docType === "credit_note" || docType === "debit_note") {
      return Boolean(
        db.prepare("SELECT 1 FROM adjustment_notes WHERE note_number = ?").get(candidate)
      );
    }
    if (docType === "inventory_item") {
      return Boolean(
        db.prepare("SELECT 1 FROM inventory_items WHERE item_code = ?").get(candidate)
      );
    }
    return false;
  };
  while (checkExists(formatSequenceNumber(docType, seq, prefix, fy, padding, pattern))) {
    seq++;
  }
  return {
    documentNumber: formatSequenceNumber(docType, seq, prefix, fy, padding, pattern),
    sequenceValue: seq,
    financialYear: fy
  };
}
function bumpSequencePast(docType, usedNumber) {
  const db = getDb();
  const row = db.prepare("SELECT next_number FROM document_sequences WHERE doc_type = ?").get(docType);
  if (!row) return;
  const nextAvailable = getNextAvailableDocumentNumber(docType);
  let targetNext = nextAvailable.sequenceValue;
  if (usedNumber === nextAvailable.documentNumber) {
    targetNext = nextAvailable.sequenceValue + 1;
  }
  if (targetNext > row.next_number) {
    db.prepare("UPDATE document_sequences SET next_number = ?, updated_at = ? WHERE doc_type = ?").run(
      targetNext,
      (/* @__PURE__ */ new Date()).toISOString(),
      docType
    );
  }
}

// server/migrations.ts
import fs3 from "node:fs";
import path3 from "node:path";
import crypto from "node:crypto";
var DEFAULT_COMPANY_JSON = JSON.stringify({
  name: "CRAFT COMFORT",
  legalEntityName: "CRAFT COMFORT HVAC Solutions",
  divisionSubtitle: "HVAC Solutions, Air Conditioning, Ventilation System, Fresh Air/Exhaust Systems",
  serviceDescription: "Supply, Installation & Commissioning of Air Conditioning Systems",
  address: "09-07-4/2, MD ALI Street, Gandhi nagar, KAKINADA-533004 KAKINADA.Dt.",
  phone: "9849562336",
  email: "craftcomfort.kakinada@gmail.com",
  gstin: "37AMPPP7762B1ZM",
  pan: "",
  state: "Andhra Pradesh",
  stateCode: "37",
  documentFooter: "",
  signatureDetails: "Authorized Signatory",
  bankDetails: {
    beneficiaryName: "CRAFT COMFORT",
    bankName: "ICICI Bank, KAKINADA",
    accountType: "Current Account",
    accountNumber: "028005001850",
    ifscCode: "ICIC0000280",
    branchAddress: "Suryarao peta, KAKINADA"
  },
  branding: {
    mitsubishiLogoUrl: "/assets/mitsubishi_logo_xl.png",
    stampImageUrl: "/assets/craft_comfort_stamp.png",
    signatureImageUrl: "",
    showStamp: true,
    showMitsubishiLogo: true,
    authorizedSignatoryLabel: "for CRAFT COMFORT HVAC Solutions"
  }
});
function hasColumn(tableName, columnName) {
  const db = getDb();
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  return cols.some((c) => c.name === columnName);
}
function tableExists(tableName) {
  const db = getDb();
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(tableName);
  return Boolean(row);
}
var MIGRATIONS = [
  {
    version: 1,
    name: "auth_users_sessions_audit",
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL CHECK (role IN ('Administrator', 'Manager', 'Staff')),
          password_hash TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          must_reset_password INTEGER NOT NULL DEFAULT 0,
          failed_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_login_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL UNIQUE,
          csrf_token TEXT NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          ip_address TEXT,
          user_agent TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor_user_id TEXT,
          actor_username TEXT,
          actor_role TEXT,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT,
          details_json TEXT NOT NULL DEFAULT '{}',
          ip_address TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
      `);
    }
  },
  {
    version: 2,
    name: "crm_customer_enhancements",
    up: () => {
      const db = getDb();
      const additions = [
        ["category", "TEXT NOT NULL DEFAULT 'Commercial'"],
        ["pan", "TEXT NOT NULL DEFAULT ''"],
        ["designation", "TEXT NOT NULL DEFAULT ''"],
        ["secondary_contact", "TEXT NOT NULL DEFAULT ''"],
        ["deleted_at", "TEXT"]
      ];
      for (const [col, def] of additions) {
        if (!hasColumn("customers", col)) {
          db.exec(`ALTER TABLE customers ADD COLUMN ${col} ${def};`);
        }
      }
    }
  },
  {
    version: 3,
    name: "documents_revisions_and_sequences",
    up: () => {
      const db = getDb();
      const docAdditions = [
        ["revision_number", "INTEGER NOT NULL DEFAULT 1"],
        ["parent_document_id", "TEXT"],
        ["converted_to_id", "TEXT"],
        ["due_date", "TEXT"],
        ["discount_amount", "REAL NOT NULL DEFAULT 0"],
        ["additional_charges", "REAL NOT NULL DEFAULT 0"],
        ["round_off", "REAL NOT NULL DEFAULT 0"],
        ["company_snapshot_json", "TEXT"],
        ["created_by", "TEXT"],
        ["deleted_at", "TEXT"]
      ];
      for (const [col, def] of docAdditions) {
        if (!hasColumn("documents", col)) {
          db.exec(`ALTER TABLE documents ADD COLUMN ${col} ${def};`);
        }
      }
      db.exec(`
        CREATE TABLE IF NOT EXISTS document_revisions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          revision_number INTEGER NOT NULL,
          total_amount REAL NOT NULL DEFAULT 0,
          data_json TEXT NOT NULL,
          change_summary TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_doc_revisions_doc ON document_revisions(document_id);
      `);
      if (!hasColumn("document_sequences", "financial_year")) {
        const fy2 = getCurrentFinancialYearCode();
        const existingSeqs = db.prepare("SELECT doc_type, prefix, next_number, updated_at FROM document_sequences").all();
        db.exec(`
          CREATE TABLE document_sequences_new (
            doc_type TEXT PRIMARY KEY CHECK (doc_type IN ('quotation', 'invoice', 'amc', 'service_ticket', 'credit_note', 'debit_note', 'inventory_item')),
            prefix TEXT NOT NULL,
            next_number INTEGER NOT NULL DEFAULT 1,
            financial_year TEXT NOT NULL DEFAULT '${fy2}',
            padding INTEGER NOT NULL DEFAULT 3,
            format_pattern TEXT NOT NULL DEFAULT '{PREFIX}{NUM}',
            updated_at TEXT NOT NULL
          );
        `);
        const insertNew = db.prepare(
          `INSERT INTO document_sequences_new (doc_type, prefix, next_number, financial_year, padding, format_pattern, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const seq of existingSeqs) {
          const padding = seq.doc_type === "invoice" ? 2 : 3;
          const pattern = seq.doc_type === "invoice" ? "{NUM}{PREFIX}" : "{PREFIX}{NUM}";
          insertNew.run(seq.doc_type, seq.prefix, seq.next_number, fy2, padding, pattern, seq.updated_at);
        }
        db.exec("DROP TABLE document_sequences;");
        db.exec("ALTER TABLE document_sequences_new RENAME TO document_sequences;");
      }
      const fy = getCurrentFinancialYearCode();
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const extraSeqs = [
        ["quotation", `CC ${fy}/`, 3, "{PREFIX}{NUM}"],
        ["invoice", `/CC/20${fy}`, 2, "{NUM}{PREFIX}"],
        ["amc", `CC-AMC-${fy}/`, 3, "{PREFIX}{NUM}"],
        ["service_ticket", `SVC-${fy}-`, 3, "{PREFIX}{NUM}"],
        ["credit_note", `CN-${fy}-`, 3, "{PREFIX}{NUM}"],
        ["debit_note", `DN-${fy}-`, 3, "{PREFIX}{NUM}"],
        ["inventory_item", "CC-PART-", 4, "{PREFIX}{NUM}"]
      ];
      const seedSeq = db.prepare(
        `INSERT OR IGNORE INTO document_sequences (doc_type, prefix, next_number, financial_year, padding, format_pattern, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?)`
      );
      for (const [docType, prefix, padding, pattern] of extraSeqs) {
        seedSeq.run(docType, prefix, fy, padding, pattern, now);
      }
    }
  },
  {
    version: 4,
    name: "payments_and_adjustment_notes",
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS payments (
          id TEXT PRIMARY KEY,
          invoice_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          payment_date TEXT NOT NULL,
          amount REAL NOT NULL CHECK (amount > 0),
          payment_method TEXT NOT NULL,
          reference_number TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          recorded_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS adjustment_notes (
          id TEXT PRIMARY KEY,
          note_number TEXT NOT NULL UNIQUE,
          note_type TEXT NOT NULL CHECK (note_type IN ('credit_note', 'debit_note')),
          invoice_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL DEFAULT '',
          note_date TEXT NOT NULL,
          reason TEXT NOT NULL,
          subtotal REAL NOT NULL DEFAULT 0,
          gst_amount REAL NOT NULL DEFAULT 0,
          total_amount REAL NOT NULL DEFAULT 0,
          is_inter_state INTEGER NOT NULL DEFAULT 0,
          items_json TEXT NOT NULL DEFAULT '[]',
          status TEXT NOT NULL DEFAULT 'Issued',
          created_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);
        CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
        CREATE INDEX IF NOT EXISTS idx_adj_notes_invoice ON adjustment_notes(invoice_id);
      `);
    }
  },
  {
    version: 5,
    name: "amc_contracts_and_visits",
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS amc_contracts (
          id TEXT PRIMARY KEY,
          amc_number TEXT NOT NULL UNIQUE,
          document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          equipment_details TEXT NOT NULL DEFAULT '',
          equipment_location TEXT NOT NULL DEFAULT '',
          capacity_label TEXT NOT NULL DEFAULT '',
          serial_numbers TEXT NOT NULL DEFAULT '',
          installation_date TEXT,
          start_date TEXT NOT NULL,
          expiry_date TEXT NOT NULL,
          contract_value REAL NOT NULL DEFAULT 0,
          gst_amount REAL NOT NULL DEFAULT 0,
          total_value REAL NOT NULL DEFAULT 0,
          payment_terms TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL CHECK (status IN ('Draft', 'Active', 'Pending Renewal', 'Expired', 'Cancelled')) DEFAULT 'Active',
          renewed_from_id TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS amc_visits (
          id TEXT PRIMARY KEY,
          contract_id TEXT NOT NULL REFERENCES amc_contracts(id) ON DELETE CASCADE,
          visit_number INTEGER NOT NULL,
          scheduled_date TEXT NOT NULL,
          actual_visit_date TEXT,
          service_engineer TEXT NOT NULL DEFAULT '',
          equipment_condition TEXT NOT NULL DEFAULT '',
          work_performed TEXT NOT NULL DEFAULT '',
          spare_parts_used TEXT NOT NULL DEFAULT '',
          observations TEXT NOT NULL DEFAULT '',
          customer_acknowledgement TEXT NOT NULL DEFAULT '',
          next_service_date TEXT,
          status TEXT NOT NULL CHECK (status IN ('Scheduled', 'Completed', 'Overdue', 'Cancelled')) DEFAULT 'Scheduled',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_amc_contracts_customer ON amc_contracts(customer_id);
        CREATE INDEX IF NOT EXISTS idx_amc_contracts_expiry ON amc_contracts(expiry_date);
        CREATE INDEX IF NOT EXISTS idx_amc_visits_contract ON amc_visits(contract_id);
        CREATE INDEX IF NOT EXISTS idx_amc_visits_scheduled ON amc_visits(scheduled_date);
      `);
    }
  },
  {
    version: 6,
    name: "service_tickets_work_orders",
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS service_tickets (
          id TEXT PRIMARY KEY,
          ticket_number TEXT NOT NULL UNIQUE,
          customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          equipment TEXT NOT NULL DEFAULT '',
          site_address TEXT NOT NULL DEFAULT '',
          complaint_date TEXT NOT NULL,
          complaint_description TEXT NOT NULL,
          priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')) DEFAULT 'Medium',
          assigned_engineer TEXT NOT NULL DEFAULT '',
          target_resolution_date TEXT,
          status TEXT NOT NULL CHECK (status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts', 'Resolved', 'Closed')) DEFAULT 'New',
          diagnosis TEXT NOT NULL DEFAULT '',
          work_performed TEXT NOT NULL DEFAULT '',
          materials_used TEXT NOT NULL DEFAULT '',
          recommendations TEXT NOT NULL DEFAULT '',
          technician_signature TEXT NOT NULL DEFAULT '',
          customer_acknowledgement TEXT NOT NULL DEFAULT '',
          resolved_at TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_service_tickets_customer ON service_tickets(customer_id);
        CREATE INDEX IF NOT EXISTS idx_service_tickets_status ON service_tickets(status);
      `);
    }
  },
  {
    version: 7,
    name: "inventory_and_stock_movements",
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS inventory_items (
          id TEXT PRIMARY KEY,
          item_code TEXT NOT NULL UNIQUE,
          item_name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Spare Parts',
          manufacturer TEXT NOT NULL DEFAULT '',
          model TEXT NOT NULL DEFAULT '',
          unit TEXT NOT NULL DEFAULT 'Nos',
          purchase_price REAL NOT NULL DEFAULT 0,
          selling_price REAL NOT NULL DEFAULT 0,
          gst_rate REAL NOT NULL DEFAULT 18,
          hsn_code TEXT NOT NULL DEFAULT '84159000',
          current_stock REAL NOT NULL DEFAULT 0,
          minimum_stock REAL NOT NULL DEFAULT 0,
          location TEXT NOT NULL DEFAULT 'Main Warehouse',
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stock_movements (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
          movement_type TEXT NOT NULL CHECK (movement_type IN ('Stock In', 'Stock Out', 'Adjustment', 'Purchase', 'Service Consumption')),
          quantity REAL NOT NULL,
          previous_stock REAL NOT NULL,
          new_stock REAL NOT NULL,
          unit_cost REAL NOT NULL DEFAULT 0,
          reference_type TEXT,
          reference_id TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(item_id);
      `);
    }
  },
  {
    version: 8,
    name: "notifications_and_backup_infrastructure",
    up: () => {
      const db = getDb();
      db.exec(`
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          rule_key TEXT UNIQUE,
          category TEXT NOT NULL,
          severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')) DEFAULT 'info',
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          entity_type TEXT,
          entity_id TEXT,
          is_read INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backup_history (
          id TEXT PRIMARY KEY,
          filename TEXT NOT NULL,
          file_path TEXT NOT NULL,
          backup_type TEXT NOT NULL CHECK (backup_type IN ('manual', 'scheduled', 'pre_migration')),
          size_bytes INTEGER NOT NULL DEFAULT 0,
          checksum TEXT NOT NULL,
          integrity_status TEXT NOT NULL DEFAULT 'ok',
          created_by TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS backup_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          auto_daily_enabled INTEGER NOT NULL DEFAULT 1,
          retention_days INTEGER NOT NULL DEFAULT 14,
          last_auto_backup_at TEXT,
          email_notifications_json TEXT NOT NULL DEFAULT '{"enabled":false,"smtpHost":"","fromAddress":""}'
        );

        INSERT OR IGNORE INTO backup_settings (id, auto_daily_enabled, retention_days)
        VALUES (1, 1, 14);
      `);
    }
  }
];
function ensureBaseTables() {
  const db = getDb();
  const fy = getCurrentFinancialYearCode();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      billing_address TEXT NOT NULL DEFAULT '',
      shipping_address TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'Andhra Pradesh',
      state_code TEXT NOT NULL DEFAULT '37',
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_sequences (
      doc_type TEXT PRIMARY KEY,
      prefix TEXT NOT NULL,
      next_number INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      document_number TEXT NOT NULL,
      document_type TEXT NOT NULL CHECK (document_type IN ('quotation', 'invoice', 'amc')),
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      document_date TEXT NOT NULL,
      valid_until TEXT,
      total_amount REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      gst_details_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL CHECK (status IN ('Draft', 'Sent', 'Approved', 'Rejected', 'Cancelled', 'Completed')) DEFAULT 'Draft',
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(document_type, document_number)
    );

    CREATE TABLE IF NOT EXISTS document_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(document_type);
    CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
    CREATE INDEX IF NOT EXISTS idx_documents_customer ON documents(customer_id);
    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
    CREATE INDEX IF NOT EXISTS idx_history_doc ON document_history(document_id);
  `);
  const existingCompany = db.prepare("SELECT id FROM company_settings WHERE id = 1").get();
  if (!existingCompany) {
    db.prepare("INSERT INTO company_settings (id, data_json, updated_at) VALUES (1, ?, ?)").run(
      DEFAULT_COMPANY_JSON,
      now
    );
  }
  const insertSeq = db.prepare(
    "INSERT OR IGNORE INTO document_sequences (doc_type, prefix, next_number, updated_at) VALUES (?, ?, 1, ?)"
  );
  insertSeq.run("quotation", `CC ${fy}/`, now);
  insertSeq.run("invoice", `/CC/20${fy}`, now);
  insertSeq.run("amc", `CC-AMC-${fy}/`, now);
}
async function runMigrations() {
  const db = getDb();
  const hadExistingTables = tableExists("documents");
  ensureBaseTables();
  const appliedRows = db.prepare("SELECT version FROM schema_migrations").all();
  const applied = new Set(appliedRows.map((r) => r.version));
  const pending = MIGRATIONS.filter((m) => !applied.has(m.version));
  if (pending.length === 0) {
    return;
  }
  if (hadExistingTables && applied.size < MIGRATIONS.length) {
    try {
      const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
      const filename = `pre-migration-${ts}.db`;
      const destPath = path3.join(BACKUPS_DIR, filename);
      await createNativeSnapshot(destPath);
      const stat = fs3.statSync(destPath);
      const hash = crypto.createHash("sha256").update(fs3.readFileSync(destPath)).digest("hex");
      for (const step of pending) {
        runInTransaction(() => {
          step.up();
          db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
            step.version,
            step.name,
            (/* @__PURE__ */ new Date()).toISOString()
          );
        });
      }
      if (tableExists("backup_history")) {
        db.prepare(
          `INSERT INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
           VALUES (?, ?, ?, 'pre_migration', ?, ?, 'ok', 'system', ?)`
        ).run(
          `BKP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          filename,
          destPath,
          stat.size,
          hash,
          (/* @__PURE__ */ new Date()).toISOString()
        );
      }
      return;
    } catch (err) {
      console.error("[Migrations] Pre-migration snapshot failed, aborting migration:", err);
      throw err;
    }
  }
  for (const step of pending) {
    runInTransaction(() => {
      step.up();
      db.prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)").run(
        step.version,
        step.name,
        (/* @__PURE__ */ new Date()).toISOString()
      );
    });
  }
}

// server/auth.ts
import crypto2 from "node:crypto";
var SESSION_COOKIE_NAME = "cc_session";
var CSRF_COOKIE_NAME = "cc_csrf";
var SESSION_DURATION_MS = 12 * 60 * 60 * 1e3;
var MAX_LOGIN_ATTEMPTS = 5;
var LOCKOUT_DURATION_MS = 5 * 60 * 1e3;
var rateBuckets = /* @__PURE__ */ new Map();
function checkRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (rateBuckets.size > 500) {
    for (const [k, vals] of rateBuckets.entries()) {
      const fresh = vals.filter((t) => t > cutoff);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }
  const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}
function hashPassword(password) {
  const salt = crypto2.randomBytes(16);
  const derived = crypto2.argon2Sync("argon2id", {
    message: password,
    nonce: salt,
    parallelism: 1,
    tagLength: 32,
    memory: 65536,
    passes: 3
  });
  return `argon2id$m=65536,t=3,p=1$${salt.toString("base64")}$${derived.toString("base64")}`;
}
function verifyPassword(password, storedHash) {
  try {
    const parts = storedHash.split("$");
    if (parts.length !== 4 || parts[0] !== "argon2id") return false;
    const salt = Buffer.from(parts[2], "base64");
    const expected = Buffer.from(parts[3], "base64");
    const actual = crypto2.argon2Sync("argon2id", {
      message: password,
      nonce: salt,
      parallelism: 1,
      tagLength: expected.length,
      memory: 65536,
      passes: 3
    });
    if (actual.length !== expected.length) return false;
    return crypto2.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
function validatePasswordStrength(password) {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password must not exceed 128 characters.";
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include both letters and numbers.";
  }
  return null;
}
function parseCookies(req) {
  const header = req.headers.cookie;
  const result = {};
  if (!header) return result;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}
function isSecureConnection(req) {
  if (process.env.COOKIE_SECURE === "true") {
    return true;
  }
  if (req.socket.encrypted) {
    return true;
  }
  if (process.env.TRUST_PROXY === "true") {
    const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    return proto === "https";
  }
  return false;
}
function setAuthCookies(req, res, rawToken, csrfToken) {
  const secureAttr = isSecureConnection(req) ? "; Secure" : "";
  const maxAge = Math.floor(SESSION_DURATION_MS / 1e3);
  res.setHeader("Set-Cookie", [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`,
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`
  ]);
}
function clearAuthCookies(req, res) {
  const secureAttr = isSecureConnection(req) ? "; Secure" : "";
  res.setHeader("Set-Cookie", [
    `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`,
    `${CSRF_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0${secureAttr}`
  ]);
}
function mapUserRow(row) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email || "",
    role: row.role,
    isActive: Boolean(row.is_active),
    mustResetPassword: Boolean(row.must_reset_password),
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function hashSessionToken(rawToken) {
  return crypto2.createHash("sha256").update(rawToken).digest("hex");
}
function createUserSession(userId, ipAddress, userAgent) {
  const db = getDb();
  const rawToken = crypto2.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const csrfToken = crypto2.randomBytes(24).toString("base64url");
  const sessionId = `SES-${crypto2.randomUUID().slice(0, 12).toUpperCase()}`;
  const now = /* @__PURE__ */ new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DURATION_MS).toISOString();
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now.toISOString());
  db.prepare(
    `INSERT INTO sessions (id, token_hash, csrf_token, user_id, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(sessionId, tokenHash, csrfToken, userId, expiresAt, ipAddress, userAgent, now.toISOString());
  return { rawToken, csrfToken, sessionId, expiresAt };
}
function resolveSession(req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { user: null, csrfToken: null, sessionId: null };
  }
  const db = getDb();
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const row = db.prepare(
    `SELECT s.id AS session_id, s.csrf_token, s.expires_at, u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
  ).get(tokenHash);
  if (!row) {
    return { user: null, csrfToken: null, sessionId: null };
  }
  if (row.expires_at <= nowIso || !row.is_active) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(row.session_id);
    return { user: null, csrfToken: null, sessionId: null };
  }
  return {
    user: mapUserRow(row),
    csrfToken: row.csrf_token,
    sessionId: row.session_id
  };
}
function revokeSessionById(sessionId) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
}
function revokeAllUserSessions(userId) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
function revokeOtherUserSessions(userId, keepSessionId) {
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(userId, keepSessionId);
}
function verifyCsrfHeader(ctx) {
  if (ctx.method === "GET" || ctx.method === "HEAD" || ctx.method === "OPTIONS") {
    return true;
  }
  if (!ctx.csrfToken) return false;
  const headerVal = String(ctx.req.headers["x-csrf-token"] || "");
  if (!headerVal) return false;
  const expectedBuf = Buffer.from(ctx.csrfToken);
  const actualBuf = Buffer.from(headerVal);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto2.timingSafeEqual(expectedBuf, actualBuf);
}
function logAudit(actor, action, entityType, entityId, details = {}, ipAddress = "") {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details_json, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      actor?.id || null,
      actor?.username || "system",
      actor?.role || "system",
      action,
      entityType,
      entityId,
      JSON.stringify(details ?? {}),
      ipAddress,
      (/* @__PURE__ */ new Date()).toISOString()
    );
  } catch (err) {
    console.error("[Audit Log Error]", err);
  }
}
function getClientIp(req) {
  if (process.env.TRUST_PROXY === "true") {
    const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (fwd) return fwd;
  }
  return req.socket.remoteAddress || "unknown";
}
function requireAuth(ctx) {
  if (!ctx.user) {
    const err = new Error("Authentication required");
    err.statusCode = 401;
    throw err;
  }
  return ctx.user;
}
function requireRole(ctx, allowed) {
  const user = requireAuth(ctx);
  if (!allowed.includes(user.role)) {
    const err = new Error(`Forbidden: Requires ${allowed.join(" or ")} role`);
    err.statusCode = 403;
    throw err;
  }
  return user;
}
function seedAdminFromEnvIfEmpty() {
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
  if (countRow.cnt > 0) return;
  const envUser = (process.env.CRAFT_COMFORT_ADMIN_USER || "").trim();
  const envPass = process.env.CRAFT_COMFORT_ADMIN_PASS || "";
  if (!envUser || !envPass) return;
  const strengthErr = validatePasswordStrength(envPass);
  if (strengthErr) {
    console.warn("[Auth] CRAFT_COMFORT_ADMIN_PASS skipped:", strengthErr);
    return;
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = `USR-${crypto2.randomUUID().slice(0, 8).toUpperCase()}`;
  db.prepare(
    `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
     VALUES (?, ?, 'System Administrator', '', 'Administrator', ?, 1, 0, ?, ?)`
  ).run(id, envUser.toLowerCase(), hashPassword(envPass), now, now);
}

// server/backup.ts
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
import fs4 from "node:fs";
import path4 from "node:path";
import crypto3 from "node:crypto";

// server/httpUtils.ts
var HttpError = class extends Error {
  statusCode;
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
};
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}
function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new HttpError(413, "Request payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, "Invalid JSON payload"));
      }
    });
    req.on("error", reject);
  });
}
function readRawBody(req, maxBytes = 50 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    req.on("data", (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new HttpError(413, "Backup upload exceeds maximum size limit (50MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
function parseFlexibleDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  const dmy = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    let year = Number(dmy[3]);
    if (year < 100) year += 2e3;
    const d = new Date(year, month, day);
    return isNaN(d.getTime()) ? null : d;
  }
  const cleaned = trimmed.replace(/(\d+)(st|nd|rd|th)/i, "$1");
  const parsed = new Date(cleaned);
  return isNaN(parsed.getTime()) ? null : parsed;
}
function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}
function toIsoDate(d) {
  return d.toISOString().slice(0, 10);
}

// server/backup.ts
function computeSha256(filePath) {
  const buf = fs4.readFileSync(filePath);
  return crypto3.createHash("sha256").update(buf).digest("hex");
}
function verifySqliteBackupFile(filePath) {
  if (!fs4.existsSync(filePath)) {
    return { ok: false, error: "Backup file does not exist." };
  }
  const stat = fs4.statSync(filePath);
  if (stat.size < 100) {
    return { ok: false, error: "Backup file is empty or truncated." };
  }
  const fd = fs4.openSync(filePath, "r");
  const header = Buffer.alloc(16);
  fs4.readSync(fd, header, 0, 16, 0);
  fs4.closeSync(fd);
  if (!header.toString("utf8", 0, 15).startsWith("SQLite format 3")) {
    return { ok: false, error: "Invalid SQLite database file header." };
  }
  let checkConn = null;
  try {
    checkConn = new DatabaseSync2(filePath, { readOnly: true });
    const integrity = checkConn.prepare("PRAGMA integrity_check").get();
    if (!integrity || integrity.integrity_check !== "ok") {
      return { ok: false, error: `SQLite integrity check failed: ${integrity?.integrity_check}` };
    }
    const tables = checkConn.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    const tableSet = new Set(tables.map((t) => t.name));
    for (const reqTable of ["company_settings", "customers", "documents"]) {
      if (!tableSet.has(reqTable)) {
        return { ok: false, error: `Missing required Craft Comfort table: ${reqTable}` };
      }
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "Failed to inspect SQLite backup file." };
  } finally {
    if (checkConn) {
      try {
        checkConn.close();
      } catch {
      }
    }
  }
}
async function createDatabaseBackup(backupType, createdBy = "system") {
  const ts = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const filename = `craft-comfort-${backupType}-${ts}.db`;
  const destPath = path4.join(BACKUPS_DIR, filename);
  await createNativeSnapshot(destPath);
  const check = verifySqliteBackupFile(destPath);
  if (!check.ok) {
    if (fs4.existsSync(destPath)) fs4.unlinkSync(destPath);
    throw new HttpError(500, check.error || "Backup integrity verification failed");
  }
  const stat = fs4.statSync(destPath);
  const checksum = computeSha256(destPath);
  const id = `BKP-${crypto3.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const db = getDb();
  db.prepare(
    `INSERT INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ok', ?, ?)`
  ).run(id, filename, destPath, backupType, stat.size, checksum, createdBy, now);
  if (backupType === "scheduled") {
    db.prepare("UPDATE backup_settings SET last_auto_backup_at = ? WHERE id = 1").run(now);
  }
  applyRetentionPolicy();
  return db.prepare("SELECT * FROM backup_history WHERE id = ?").get(id);
}
function applyRetentionPolicy() {
  const db = getDb();
  const settings = db.prepare("SELECT retention_days FROM backup_settings WHERE id = 1").get();
  const retentionDays = Math.max(1, settings?.retention_days ?? 14);
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1e3).toISOString();
  const validBackups = db.prepare("SELECT * FROM backup_history WHERE integrity_status = 'ok' ORDER BY created_at DESC").all();
  if (validBackups.length <= 1) {
    return;
  }
  const removable = validBackups.slice(1).filter((b) => b.created_at < cutoff);
  for (const bkp of removable) {
    try {
      if (bkp.file_path && fs4.existsSync(bkp.file_path)) {
        fs4.unlinkSync(bkp.file_path);
      }
      db.prepare("DELETE FROM backup_history WHERE id = ?").run(bkp.id);
    } catch (err) {
      console.warn("[Backup Retention] Could not delete expired backup:", bkp.filename, err);
    }
  }
}
function recordSafetyBackupInRestoredDb(safetyBackup, restoredRow) {
  const db = getDb();
  if (restoredRow) {
    db.prepare(
      `INSERT OR IGNORE INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      restoredRow.id,
      restoredRow.filename,
      restoredRow.file_path,
      restoredRow.backup_type,
      restoredRow.size_bytes,
      restoredRow.checksum,
      restoredRow.integrity_status,
      restoredRow.created_by,
      restoredRow.created_at
    );
  }
  if (safetyBackup) {
    db.prepare(
      `INSERT OR IGNORE INTO backup_history (id, filename, file_path, backup_type, size_bytes, checksum, integrity_status, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      safetyBackup.id,
      safetyBackup.filename,
      safetyBackup.file_path,
      safetyBackup.backup_type,
      safetyBackup.size_bytes,
      safetyBackup.checksum,
      safetyBackup.integrity_status,
      safetyBackup.created_by,
      safetyBackup.created_at
    );
  }
}
async function restoreBackupById(backupId, actor, ip) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM backup_history WHERE id = ?").get(backupId);
  if (!row) {
    throw new HttpError(404, "Backup record not found");
  }
  if (!row.file_path || !fs4.existsSync(row.file_path)) {
    throw new HttpError(404, "Backup file missing from disk");
  }
  const check = verifySqliteBackupFile(row.file_path);
  if (!check.ok) {
    throw new HttpError(400, check.error || "Backup file failed integrity check");
  }
  const safetyBackup = await createDatabaseBackup("manual", `${actor.username} (pre-restore)`);
  replaceDatabaseWithFile(row.file_path);
  await runMigrations();
  recordSafetyBackupInRestoredDb(safetyBackup, row);
  logAudit(actor, "backup_restored", "database", row.id, { filename: row.filename }, ip);
  return {
    restored: true,
    filename: row.filename,
    safetyBackupFilename: safetyBackup?.filename || ""
  };
}
async function restoreFromUploadedBuffer(buffer, originalName, actor, ip) {
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_") || "uploaded-restore.db";
  const tempPath = path4.join(BACKUPS_DIR, `tmp-verify-${Date.now()}-${safeName}`);
  fs4.writeFileSync(tempPath, buffer);
  try {
    const check = verifySqliteBackupFile(tempPath);
    if (!check.ok) {
      throw new HttpError(400, check.error || "Uploaded file is not a valid Craft Comfort SQLite database.");
    }
    const safetyBackup = await createDatabaseBackup("manual", `${actor.username} (pre-upload-restore)`);
    replaceDatabaseWithFile(tempPath);
    await runMigrations();
    recordSafetyBackupInRestoredDb(safetyBackup);
    logAudit(actor, "backup_restored_upload", "database", null, { originalName: safeName }, ip);
    return {
      restored: true,
      filename: safeName,
      safetyBackupFilename: safetyBackup?.filename || ""
    };
  } finally {
    if (fs4.existsSync(tempPath)) {
      fs4.unlinkSync(tempPath);
    }
  }
}
var schedulerTimer = null;
function startBackupScheduler() {
  const runCheck = async () => {
    try {
      const db = getDb();
      const settings = db.prepare("SELECT auto_daily_enabled, last_auto_backup_at FROM backup_settings WHERE id = 1").get();
      if (!settings || !settings.auto_daily_enabled) return;
      const last = settings.last_auto_backup_at ? new Date(settings.last_auto_backup_at).getTime() : 0;
      const twentyFourHours = 24 * 60 * 60 * 1e3;
      if (Date.now() - last >= twentyFourHours) {
        await createDatabaseBackup("scheduled", "scheduler");
      }
    } catch (err) {
      console.error("[Backup Scheduler Error]", err);
    }
  };
  setTimeout(() => void runCheck(), 5e3);
  schedulerTimer = setInterval(() => void runCheck(), 60 * 60 * 1e3);
  schedulerTimer.unref();
}
function stopBackupScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

// server/routes/authRoutes.ts
import crypto4 from "node:crypto";
async function handleAuthRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/auth/status" && method === "GET") {
    const db = getDb();
    const row = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
    sendJson(res, 200, {
      needsSetup: row.cnt === 0,
      authenticated: Boolean(ctx.user),
      user: ctx.user,
      csrfToken: ctx.csrfToken
    });
    return true;
  }
  if (pathname === "/api/auth/setup" && method === "POST") {
    if (!checkRateLimit(`setup:${ip}`, 10, 60 * 1e3)) {
      throw new HttpError(429, "Too many setup attempts. Please wait a minute.");
    }
    const db = getDb();
    const body = await readJsonBody(req);
    const username = String(body.username || "").trim().toLowerCase();
    const fullName = String(body.fullName || "Administrator").trim();
    const email = String(body.email || "").trim();
    const password = String(body.password || "");
    if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
      throw new HttpError(400, "Username must be at least 3 characters (letters, numbers, ., _, -).");
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    const id = `USR-${crypto4.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const passwordHash = hashPassword(password);
    const createdRow = runInTransaction(() => {
      const countRow = db.prepare("SELECT COUNT(*) as cnt FROM users").get();
      if (countRow.cnt > 0) {
        throw new HttpError(403, "Initial setup has already been completed.");
      }
      db.prepare(
        `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'Administrator', ?, 1, 0, ?, ?)`
      ).run(id, username, fullName, email, passwordHash, now, now);
      return db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    });
    const user = mapUserRow(createdRow);
    const session = createUserSession(user.id, ip, String(req.headers["user-agent"] || ""));
    setAuthCookies(req, res, session.rawToken, session.csrfToken);
    logAudit(user, "initial_admin_setup", "user", user.id, { username: user.username }, ip);
    sendJson(res, 201, { user, csrfToken: session.csrfToken });
    return true;
  }
  if (pathname === "/api/auth/admin-reset" && method === "POST") {
    if (!checkRateLimit(`admin-reset:${ip}`, 5, 15 * 60 * 1e3)) {
      throw new HttpError(429, "Too many reset attempts from this address. Please wait 15 minutes.");
    }
    const envResetToken = (process.env.ADMIN_RESET_TOKEN || "").trim();
    if (!envResetToken) {
      throw new HttpError(403, "Administrator token reset is not configured on this server. Please configure ADMIN_RESET_TOKEN in project environment variables or use the local reset script.");
    }
    const body = await readJsonBody(req);
    const providedToken = String(body.resetToken || "").trim();
    const newPassword = String(body.newPassword || "");
    if (!providedToken) {
      throw new HttpError(400, "Security verification token is required.");
    }
    const tokenBuffer = Buffer.from(providedToken);
    const secretBuffer = Buffer.from(envResetToken);
    if (tokenBuffer.length !== secretBuffer.length || !crypto4.timingSafeEqual(tokenBuffer, secretBuffer)) {
      logAudit(null, "admin_reset_invalid_token", "auth", null, {}, ip);
      throw new HttpError(401, "Invalid security verification token.");
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    const db = getDb();
    const adminUser = db.prepare("SELECT * FROM users WHERE role = 'Administrator' ORDER BY created_at ASC LIMIT 1").get();
    if (!adminUser) {
      throw new HttpError(404, "No administrator account found in database.");
    }
    const newHash = hashPassword(newPassword);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    runInTransaction(() => {
      db.prepare("UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, must_reset_password = 0, updated_at = ? WHERE id = ?").run(
        newHash,
        now,
        adminUser.id
      );
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(adminUser.id);
    });
    logAudit(mapUserRow(adminUser), "admin_password_reset_via_token", "user", adminUser.id, { username: adminUser.username }, ip);
    sendJson(res, 200, {
      ok: true,
      message: `Administrator password for @${adminUser.username} has been successfully reset. Please sign in with your new password.`,
      username: adminUser.username
    });
    return true;
  }
  if (pathname === "/api/auth/login" && method === "POST") {
    if (!checkRateLimit(`login:${ip}`, 15, 60 * 1e3)) {
      throw new HttpError(429, "Too many login attempts from this address. Please wait a minute.");
    }
    const body = await readJsonBody(req);
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!username || !password) {
      throw new HttpError(400, "Username and password are required.");
    }
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE username = ?").get(username);
    if (!row) {
      logAudit(null, "login_failed", "auth", null, { username, reason: "unknown_user" }, ip);
      throw new HttpError(401, "Invalid username or password.");
    }
    if (!row.is_active) {
      logAudit(null, "login_blocked_inactive", "user", row.id, { username }, ip);
      throw new HttpError(403, "Account is deactivated. Contact an Administrator.");
    }
    const nowMs = Date.now();
    if (row.locked_until && new Date(row.locked_until).getTime() > nowMs) {
      const waitSec = Math.ceil((new Date(row.locked_until).getTime() - nowMs) / 1e3);
      throw new HttpError(429, `Account temporarily locked due to failed attempts. Try again in ${waitSec}s.`);
    }
    const valid = verifyPassword(password, row.password_hash);
    if (!valid) {
      const nextAttempts = (Number(row.failed_attempts) || 0) + 1;
      const lockedUntil = nextAttempts >= MAX_LOGIN_ATTEMPTS ? new Date(nowMs + LOCKOUT_DURATION_MS).toISOString() : null;
      db.prepare("UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?").run(
        nextAttempts,
        lockedUntil,
        (/* @__PURE__ */ new Date()).toISOString(),
        row.id
      );
      logAudit(
        null,
        lockedUntil ? "account_locked" : "login_failed",
        "user",
        row.id,
        { username, failedAttempts: nextAttempts },
        ip
      );
      if (lockedUntil) {
        throw new HttpError(429, "Too many failed login attempts. Account locked for 5 minutes.");
      }
      throw new HttpError(401, "Invalid username or password.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      "UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?"
    ).run(nowIso, nowIso, row.id);
    const updatedRow = db.prepare("SELECT * FROM users WHERE id = ?").get(row.id);
    const user = mapUserRow(updatedRow);
    const session = createUserSession(user.id, ip, String(req.headers["user-agent"] || ""));
    setAuthCookies(req, res, session.rawToken, session.csrfToken);
    logAudit(user, "login_success", "user", user.id, { role: user.role }, ip);
    sendJson(res, 200, { user, csrfToken: session.csrfToken });
    return true;
  }
  if (pathname === "/api/auth/logout" && method === "POST") {
    if (ctx.sessionId) {
      revokeSessionById(ctx.sessionId);
    }
    if (ctx.user) {
      logAudit(ctx.user, "logout", "user", ctx.user.id, {}, ip);
    }
    clearAuthCookies(req, res);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/auth/me" && method === "GET") {
    const user = requireAuth(ctx);
    sendJson(res, 200, { user, csrfToken: ctx.csrfToken });
    return true;
  }
  if (pathname === "/api/auth/change-password" && method === "POST") {
    const user = requireAuth(ctx);
    if (!checkRateLimit(`change_pwd:${user.id}:${ip}`, 10, 5 * 60 * 1e3)) {
      throw new HttpError(429, "Too many password change attempts. Please wait a few minutes.");
    }
    const body = await readJsonBody(req);
    const currentPassword = String(body.currentPassword || "");
    const newPassword = String(body.newPassword || "");
    const db = getDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      throw new HttpError(400, "Current password is incorrect.");
    }
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    db.prepare(
      "UPDATE users SET password_hash = ?, must_reset_password = 0, updated_at = ? WHERE id = ?"
    ).run(hashPassword(newPassword), (/* @__PURE__ */ new Date()).toISOString(), user.id);
    if (ctx.sessionId) {
      revokeOtherUserSessions(user.id, ctx.sessionId);
    }
    logAudit(user, "password_changed", "user", user.id, {}, ip);
    sendJson(res, 200, { ok: true });
    return true;
  }
  return false;
}

// server/routes/adminRoutes.ts
import crypto6 from "node:crypto";
import fs5 from "node:fs";

// server/notifications.ts
import crypto5 from "node:crypto";
function upsertNotification(ruleKey, category, severity, title, message, entityType, entityId) {
  const db = getDb();
  const existing = db.prepare("SELECT id FROM notifications WHERE rule_key = ?").get(ruleKey);
  if (existing) return;
  db.prepare(
    `INSERT INTO notifications (id, rule_key, category, severity, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `NTF-${crypto5.randomUUID().slice(0, 8).toUpperCase()}`,
    ruleKey,
    category,
    severity,
    title,
    message,
    entityType,
    entityId,
    (/* @__PURE__ */ new Date()).toISOString()
  );
}
function createImmediateNotification(category, severity, title, message, entityType = "system", entityId = "") {
  const db = getDb();
  db.prepare(
    `INSERT INTO notifications (id, rule_key, category, severity, title, message, entity_type, entity_id, is_read, created_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    `NTF-${crypto5.randomUUID().slice(0, 8).toUpperCase()}`,
    category,
    severity,
    title,
    message,
    entityType,
    entityId,
    (/* @__PURE__ */ new Date()).toISOString()
  );
}
function syncSystemNotifications() {
  const db = getDb();
  const now = /* @__PURE__ */ new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const in7Days = new Date(todayMidnight.getTime() + 7 * 864e5);
  const in15Days = new Date(todayMidnight.getTime() + 15 * 864e5);
  const in30Days = new Date(todayMidnight.getTime() + 30 * 864e5);
  const quotes = db.prepare(
    `SELECT id, document_number, customer_name, valid_until, status
       FROM documents
       WHERE document_type = 'quotation' AND deleted_at IS NULL AND status IN ('Draft', 'Sent') AND valid_until IS NOT NULL`
  ).all();
  for (const q of quotes) {
    const exp = parseFlexibleDate(q.valid_until);
    if (!exp) continue;
    if (exp < todayMidnight) {
      upsertNotification(
        `quote-expired-${q.id}`,
        "Quotation Expiry",
        "warning",
        `Quotation ${q.document_number} Expired`,
        `Quotation for ${q.customer_name || "Customer"} expired on ${q.valid_until}.`,
        "quotation",
        q.id
      );
    } else if (exp <= in7Days) {
      upsertNotification(
        `quote-expiring-${q.id}`,
        "Quotation Expiry",
        "info",
        `Quotation ${q.document_number} Expiring Soon`,
        `Quotation for ${q.customer_name || "Customer"} is valid until ${q.valid_until}.`,
        "quotation",
        q.id
      );
    }
  }
  const invoices = db.prepare(
    `SELECT d.id, d.document_number, d.customer_name, d.due_date, d.total_amount, d.status,
              COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoice_id = d.id), 0) AS paid_amount,
              COALESCE((SELECT SUM(CASE WHEN a.note_type = 'credit_note' THEN -a.total_amount ELSE a.total_amount END)
                        FROM adjustment_notes a WHERE a.invoice_id = d.id AND a.status != 'Cancelled'), 0) AS adj_net
       FROM documents d
       WHERE d.document_type = 'invoice' AND d.deleted_at IS NULL AND d.status NOT IN ('Cancelled', 'Rejected')`
  ).all();
  for (const inv of invoices) {
    const netTotal = Math.max(0, Number(inv.total_amount) + Number(inv.adj_net));
    const balance = Math.max(0, netTotal - Number(inv.paid_amount));
    if (balance <= 0.01 || !inv.due_date) continue;
    const due = parseFlexibleDate(inv.due_date);
    if (!due) continue;
    if (due < todayMidnight) {
      upsertNotification(
        `inv-overdue-${inv.id}`,
        "Overdue Payment",
        "critical",
        `Invoice ${inv.document_number} Overdue`,
        `${inv.customer_name || "Customer"} has \u20B9${balance.toLocaleString("en-IN")} overdue since ${inv.due_date}.`,
        "invoice",
        inv.id
      );
    } else if (due <= in7Days) {
      upsertNotification(
        `inv-due-soon-${inv.id}`,
        "Invoice Due",
        "warning",
        `Invoice ${inv.document_number} Due Soon`,
        `\u20B9${balance.toLocaleString("en-IN")} due from ${inv.customer_name || "Customer"} on ${inv.due_date}.`,
        "invoice",
        inv.id
      );
    }
  }
  const contracts = db.prepare("SELECT * FROM amc_contracts WHERE status IN ('Active', 'Pending Renewal', 'Expired')").all();
  for (const c of contracts) {
    const exp = parseFlexibleDate(c.expiry_date);
    if (!exp) continue;
    if (exp < todayMidnight && c.status !== "Expired") {
      db.prepare("UPDATE amc_contracts SET status = 'Expired', updated_at = ? WHERE id = ?").run(
        now.toISOString(),
        c.id
      );
      upsertNotification(
        `amc-expired-${c.id}`,
        "AMC Expiry",
        "critical",
        `AMC ${c.amc_number} Expired`,
        `Contract for ${c.customer_name} expired on ${c.expiry_date}. Renewal opportunity available.`,
        "amc_contract",
        c.id
      );
    } else if (exp >= todayMidnight && exp <= in15Days) {
      if (c.status === "Active") {
        db.prepare("UPDATE amc_contracts SET status = 'Pending Renewal', updated_at = ? WHERE id = ?").run(
          now.toISOString(),
          c.id
        );
      }
      upsertNotification(
        `amc-exp-15-${c.id}`,
        "AMC Expiry",
        "critical",
        `AMC ${c.amc_number} Expiring in \u226415 Days`,
        `Contract for ${c.customer_name} expires on ${c.expiry_date}.`,
        "amc_contract",
        c.id
      );
    } else if (exp > in15Days && exp <= in30Days) {
      upsertNotification(
        `amc-exp-30-${c.id}`,
        "AMC Expiry",
        "warning",
        `AMC ${c.amc_number} Expiring in \u226430 Days`,
        `Contract for ${c.customer_name} expires on ${c.expiry_date}. Prepare renewal offer.`,
        "amc_contract",
        c.id
      );
    }
  }
  const visits = db.prepare(
    `SELECT v.*, c.amc_number, c.customer_name
       FROM amc_visits v
       JOIN amc_contracts c ON c.id = v.contract_id
       WHERE v.status IN ('Scheduled', 'Overdue') AND c.status IN ('Active', 'Pending Renewal')`
  ).all();
  for (const v of visits) {
    const sched = parseFlexibleDate(v.scheduled_date);
    if (!sched) continue;
    if (sched < todayMidnight) {
      if (v.status === "Scheduled") {
        db.prepare("UPDATE amc_visits SET status = 'Overdue', updated_at = ? WHERE id = ?").run(
          now.toISOString(),
          v.id
        );
      }
      upsertNotification(
        `amc-visit-overdue-${v.id}`,
        "AMC Maintenance",
        "critical",
        `Overdue PM Visit #${v.visit_number} (${v.amc_number})`,
        `${v.customer_name} visit scheduled on ${v.scheduled_date} is overdue.`,
        "amc_visit",
        v.contract_id
      );
    } else if (sched <= in15Days) {
      upsertNotification(
        `amc-visit-upcoming-${v.id}`,
        "AMC Maintenance",
        "info",
        `Upcoming PM Visit #${v.visit_number} (${v.amc_number})`,
        `${v.customer_name} scheduled maintenance visit on ${v.scheduled_date}.`,
        "amc_visit",
        v.contract_id
      );
    }
  }
  const tickets = db.prepare(
    "SELECT * FROM service_tickets WHERE status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts') AND priority IN ('High', 'Critical')"
  ).all();
  for (const t of tickets) {
    upsertNotification(
      `svc-open-${t.id}`,
      "Service Call",
      t.priority === "Critical" ? "critical" : "warning",
      `${t.priority} Ticket ${t.ticket_number}`,
      `${t.customer_name}: ${t.complaint_description.slice(0, 90)}`,
      "service_ticket",
      t.id
    );
  }
  const lowItems = db.prepare("SELECT * FROM inventory_items WHERE is_active = 1 AND current_stock <= minimum_stock").all();
  for (const item of lowItems) {
    upsertNotification(
      `inv-low-${item.id}-${item.current_stock}`,
      "Low Inventory",
      item.current_stock <= 0 ? "critical" : "warning",
      `Low Stock: ${item.item_name}`,
      `Code ${item.item_code} stock is ${item.current_stock} ${item.unit} (Min: ${item.minimum_stock}).`,
      "inventory_item",
      item.id
    );
  }
}

// server/routes/adminRoutes.ts
var VALID_ROLES = /* @__PURE__ */ new Set(["Administrator", "Manager", "Staff"]);
var VALID_SEQ_TYPES = /* @__PURE__ */ new Set([
  "quotation",
  "invoice",
  "amc",
  "service_ticket",
  "credit_note",
  "debit_note",
  "inventory_item"
]);
function isSafeMediaUrl(urlVal) {
  if (!urlVal) return true;
  if (typeof urlVal !== "string") return false;
  const trimmed = urlVal.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  return false;
}
async function handleAdminRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/company") {
    if (method === "GET") {
      requireAuth(ctx);
      const db = getDb();
      const row = db.prepare("SELECT data_json FROM company_settings WHERE id = 1").get();
      sendJson(res, 200, row ? JSON.parse(row.data_json) : null);
      return true;
    }
    if (method === "PUT") {
      const admin = requireRole(ctx, ["Administrator"]);
      const body = await readJsonBody(req);
      if (!body || typeof body !== "object" || !String(body.name || "").trim()) {
        throw new HttpError(400, "Valid company profile with company name is required.");
      }
      if (body.branding && typeof body.branding === "object") {
        const b = body.branding;
        if (!isSafeMediaUrl(b.mitsubishiLogoUrl) || !isSafeMediaUrl(b.stampImageUrl) || !isSafeMediaUrl(b.signatureImageUrl)) {
          throw new HttpError(400, "Invalid branding image URL format. Only relative paths, HTTP(S) URLs, or PNG/JPEG/WEBP data URIs are permitted.");
        }
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const db = getDb();
      db.prepare(
        `INSERT INTO company_settings (id, data_json, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
      ).run(JSON.stringify(body), now);
      logAudit(admin, "company_settings_updated", "company_settings", "1", { name: body.name }, ip);
      createImmediateNotification(
        "Administration",
        "info",
        "Company Settings Updated",
        `${admin.username} updated company settings for future documents. Issued documents remain unchanged.`,
        "company_settings",
        "1"
      );
      sendJson(res, 200, body);
      return true;
    }
  }
  if (pathname === "/api/sequences" && method === "GET") {
    requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare("SELECT * FROM document_sequences ORDER BY doc_type ASC").all();
    sendJson(
      res,
      200,
      rows.map((r) => ({
        docType: r.doc_type,
        prefix: r.prefix,
        nextNumber: r.next_number,
        financialYear: r.financial_year,
        padding: r.padding,
        formatPattern: r.format_pattern,
        updatedAt: r.updated_at,
        previewNext: getNextAvailableDocumentNumber(r.doc_type).documentNumber
      }))
    );
    return true;
  }
  const seqNextMatch = pathname.match(/^\/api\/sequences\/([^/]+)\/next$/);
  if (seqNextMatch && method === "GET") {
    requireAuth(ctx);
    const docType = seqNextMatch[1];
    if (!VALID_SEQ_TYPES.has(docType)) {
      throw new HttpError(400, "Invalid sequence document type");
    }
    sendJson(res, 200, getNextAvailableDocumentNumber(docType));
    return true;
  }
  const seqUpdateMatch = pathname.match(/^\/api\/sequences\/([^/]+)$/);
  if (seqUpdateMatch && method === "PUT") {
    const admin = requireRole(ctx, ["Administrator"]);
    const docType = seqUpdateMatch[1];
    if (!VALID_SEQ_TYPES.has(docType)) {
      throw new HttpError(400, "Invalid sequence document type");
    }
    const body = await readJsonBody(req);
    const prefix = String(body.prefix ?? "").trim();
    const financialYear = String(body.financialYear ?? "").trim();
    const padding = Math.min(6, Math.max(1, Number(body.padding) || 3));
    const nextNumber = Math.max(1, Number(body.nextNumber) || 1);
    const formatPattern = String(body.formatPattern || "{PREFIX}{NUM}").trim();
    if (!prefix) {
      throw new HttpError(400, "Prefix is required");
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `UPDATE document_sequences
       SET prefix = ?, financial_year = ?, padding = ?, next_number = ?, format_pattern = ?, updated_at = ?
       WHERE doc_type = ?`
    ).run(prefix, financialYear, padding, nextNumber, formatPattern, now, docType);
    logAudit(admin, "sequence_updated", "document_sequence", docType, { prefix, financialYear, nextNumber }, ip);
    const updated = db.prepare("SELECT * FROM document_sequences WHERE doc_type = ?").get(docType);
    sendJson(res, 200, {
      docType: updated.doc_type,
      prefix: updated.prefix,
      nextNumber: updated.next_number,
      financialYear: updated.financial_year,
      padding: updated.padding,
      formatPattern: updated.format_pattern,
      updatedAt: updated.updated_at,
      previewNext: getNextAvailableDocumentNumber(docType).documentNumber
    });
    return true;
  }
  if (pathname === "/api/users") {
    if (method === "GET") {
      requireRole(ctx, ["Administrator"]);
      const db = getDb();
      const rows = db.prepare("SELECT * FROM users ORDER BY created_at ASC").all();
      sendJson(res, 200, rows.map(mapUserRow));
      return true;
    }
    if (method === "POST") {
      const admin = requireRole(ctx, ["Administrator"]);
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim().toLowerCase();
      const fullName = String(body.fullName || "").trim();
      const email = String(body.email || "").trim();
      const role = String(body.role || "Staff").trim();
      const password = String(body.password || "");
      if (!username || username.length < 3 || !/^[a-z0-9._-]+$/.test(username)) {
        throw new HttpError(400, "Username must be at least 3 characters (letters, numbers, ., _, -).");
      }
      if (!fullName) {
        throw new HttpError(400, "Full name is required.");
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new HttpError(400, "Email format is invalid.");
      }
      if (!VALID_ROLES.has(role)) {
        throw new HttpError(400, "Invalid role selected. Allowed roles: Administrator, Manager, Staff.");
      }
      const strengthErr = validatePasswordStrength(password);
      if (strengthErr) {
        throw new HttpError(400, strengthErr);
      }
      const db = getDb();
      const id = `USR-${crypto6.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const passwordHash = hashPassword(password);
      try {
        runInTransaction(() => {
          const dup = db.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)").get(username);
          if (dup) {
            throw new HttpError(409, `Username "${username}" already exists.`);
          }
          db.prepare(
            `INSERT INTO users (id, username, full_name, email, role, password_hash, is_active, must_reset_password, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
          ).run(
            id,
            username,
            fullName,
            email,
            role,
            passwordHash,
            body.mustResetPassword ? 1 : 0,
            now,
            now
          );
        });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        const msg = String(err?.message || "");
        if (/unique|duplicate/i.test(msg)) {
          throw new HttpError(409, `Username "${username}" already exists.`);
        }
        throw new HttpError(500, "User creation failed due to an internal server error.");
      }
      logAudit(admin, "user_created", "user", id, { username, role }, ip);
      const created = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      sendJson(res, 201, mapUserRow(created));
      return true;
    }
  }
  const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (userMatch && method === "PUT") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(userMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!existing) {
      throw new HttpError(404, "User not found");
    }
    const body = await readJsonBody(req);
    const fullName = String(body.fullName ?? existing.full_name).trim();
    const email = String(body.email ?? existing.email).trim();
    const role = String(body.role ?? existing.role);
    const isActive = body.isActive !== void 0 ? body.isActive ? 1 : 0 : existing.is_active;
    if (!VALID_ROLES.has(role)) {
      throw new HttpError(400, "Invalid role");
    }
    if (id === admin.id && (!isActive || role !== "Administrator")) {
      throw new HttpError(400, "You cannot deactivate or demote your own Administrator account.");
    }
    if (existing.role === "Administrator" && (!isActive || role !== "Administrator")) {
      const otherAdmins = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'Administrator' AND is_active = 1 AND id != ?").get(id);
      if (otherAdmins.cnt === 0) {
        throw new HttpError(400, "At least one active Administrator must remain.");
      }
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `UPDATE users SET full_name = ?, email = ?, role = ?, is_active = ?, locked_until = NULL, failed_attempts = 0, updated_at = ?
       WHERE id = ?`
    ).run(fullName, email, role, isActive, now, id);
    if (!isActive) {
      revokeAllUserSessions(id);
    }
    logAudit(admin, "user_updated", "user", id, { fullName, role, isActive: Boolean(isActive) }, ip);
    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    sendJson(res, 200, mapUserRow(updated));
    return true;
  }
  const userResetMatch = pathname.match(/^\/api\/users\/([^/]+)\/reset-password$/);
  if (userResetMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(userResetMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!existing) {
      throw new HttpError(404, "User not found");
    }
    const body = await readJsonBody(req);
    const newPassword = String(body.newPassword || "");
    const strengthErr = validatePasswordStrength(newPassword);
    if (strengthErr) {
      throw new HttpError(400, strengthErr);
    }
    db.prepare(
      `UPDATE users SET password_hash = ?, must_reset_password = 1, failed_attempts = 0, locked_until = NULL, updated_at = ?
       WHERE id = ?`
    ).run(hashPassword(newPassword), (/* @__PURE__ */ new Date()).toISOString(), id);
    revokeAllUserSessions(id);
    logAudit(admin, "user_password_reset", "user", id, { targetUsername: existing.username }, ip);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/audit-logs" && method === "GET") {
    requireRole(ctx, ["Administrator"]);
    const db = getDb();
    const limit = Math.min(500, Math.max(10, Number(url.searchParams.get("limit")) || 150));
    const search = (url.searchParams.get("search") || "").trim().toLowerCase();
    const rows = db.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?").all(limit);
    let logs = rows.map((r) => ({
      id: r.id,
      actorUserId: r.actor_user_id,
      actorUsername: r.actor_username,
      actorRole: r.actor_role,
      action: r.action,
      entityType: r.entity_type,
      entityId: r.entity_id,
      details: (() => {
        try {
          return JSON.parse(r.details_json);
        } catch {
          return {};
        }
      })(),
      ipAddress: r.ip_address,
      createdAt: r.created_at
    }));
    if (search) {
      logs = logs.filter(
        (l) => l.actorUsername.toLowerCase().includes(search) || l.action.toLowerCase().includes(search) || l.entityType.toLowerCase().includes(search) || String(l.entityId || "").toLowerCase().includes(search)
      );
    }
    sendJson(res, 200, logs);
    return true;
  }
  if (pathname === "/api/backups/settings") {
    if (method === "GET") {
      requireRole(ctx, ["Administrator"]);
      const db = getDb();
      const row = db.prepare("SELECT * FROM backup_settings WHERE id = 1").get();
      sendJson(res, 200, {
        autoDailyEnabled: Boolean(row?.auto_daily_enabled ?? 1),
        retentionDays: row?.retention_days ?? 14,
        lastAutoBackupAt: row?.last_auto_backup_at ?? null,
        emailNotifications: (() => {
          try {
            return JSON.parse(row?.email_notifications_json || "{}");
          } catch {
            return { enabled: false };
          }
        })()
      });
      return true;
    }
    if (method === "PUT") {
      const admin = requireRole(ctx, ["Administrator"]);
      const body = await readJsonBody(req);
      const autoDaily = body.autoDailyEnabled ? 1 : 0;
      const retentionDays = Math.min(365, Math.max(1, Number(body.retentionDays) || 14));
      const emailJson = JSON.stringify(body.emailNotifications || { enabled: false });
      const db = getDb();
      db.prepare(
        `UPDATE backup_settings SET auto_daily_enabled = ?, retention_days = ?, email_notifications_json = ? WHERE id = 1`
      ).run(autoDaily, retentionDays, emailJson);
      logAudit(admin, "backup_settings_updated", "backup_settings", "1", { autoDaily, retentionDays }, ip);
      sendJson(res, 200, { ok: true });
      return true;
    }
  }
  if (pathname === "/api/backups") {
    if (method === "GET") {
      requireRole(ctx, ["Administrator"]);
      const db = getDb();
      const rows = db.prepare("SELECT * FROM backup_history ORDER BY created_at DESC").all();
      sendJson(
        res,
        200,
        rows.map((r) => ({
          id: r.id,
          filename: r.filename,
          backupType: r.backup_type,
          sizeBytes: r.size_bytes,
          checksum: r.checksum,
          integrityStatus: r.integrity_status,
          fileExists: Boolean(r.file_path && fs5.existsSync(r.file_path)),
          createdBy: r.created_by,
          createdAt: r.created_at
        }))
      );
      return true;
    }
    if (method === "POST") {
      const admin = requireRole(ctx, ["Administrator"]);
      const created = await createDatabaseBackup("manual", admin.username);
      logAudit(admin, "backup_created", "database", created.id, { filename: created.filename }, ip);
      sendJson(res, 201, {
        id: created.id,
        filename: created.filename,
        backupType: created.backup_type,
        sizeBytes: created.size_bytes,
        checksum: created.checksum,
        integrityStatus: created.integrity_status,
        fileExists: true,
        createdBy: created.created_by,
        createdAt: created.created_at
      });
      return true;
    }
  }
  const backupDownloadMatch = pathname.match(/^\/api\/backups\/([^/]+)\/download$/);
  if (backupDownloadMatch && method === "GET") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(backupDownloadMatch[1]);
    const db = getDb();
    const row = db.prepare("SELECT * FROM backup_history WHERE id = ?").get(id);
    if (!row || !row.file_path || !fs5.existsSync(row.file_path)) {
      throw new HttpError(404, "Backup file not found on disk.");
    }
    logAudit(admin, "backup_downloaded", "database", id, { filename: row.filename }, ip);
    const stat = fs5.statSync(row.file_path);
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${row.filename}"`,
      "Content-Length": stat.size,
      "Cache-Control": "no-store"
    });
    fs5.createReadStream(row.file_path).pipe(res);
    return true;
  }
  const backupRestoreMatch = pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
  if (backupRestoreMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(backupRestoreMatch[1]);
    const result = await restoreBackupById(id, admin, ip);
    sendJson(res, 200, result);
    return true;
  }
  if (pathname === "/api/backups/restore-upload" && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const buf = await readRawBody(req);
    const filename = String(url.searchParams.get("filename") || "uploaded-backup.db");
    const result = await restoreFromUploadedBuffer(buf, filename, admin, ip);
    sendJson(res, 200, result);
    return true;
  }
  return false;
}

// server/routes/crmRoutes.ts
import crypto7 from "node:crypto";
function mapCustomerRow(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category || "Commercial",
    billingAddress: row.billing_address || "",
    shippingAddress: row.shipping_address || "",
    gstin: row.gstin || "",
    pan: row.pan || "",
    state: row.state || "Andhra Pradesh",
    stateCode: row.state_code || "37",
    contactPerson: row.contact_person || "",
    designation: row.designation || "",
    phone: row.phone || "",
    email: row.email || "",
    secondaryContact: row.secondary_contact || "",
    city: row.city || "",
    notes: row.notes || "",
    deletedAt: row.deleted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function getCustomerCrmStats(customerId) {
  const db = getDb();
  const docs = db.prepare(
    `SELECT id, document_type, status, total_amount, updated_at
       FROM documents WHERE customer_id = ? AND deleted_at IS NULL`
  ).all(customerId);
  const quotes = docs.filter((d) => d.document_type === "quotation");
  const invoices = docs.filter((d) => d.document_type === "invoice" && d.status !== "Cancelled" && d.status !== "Rejected");
  const totalInvoiced = round2(invoices.reduce((sum, inv) => sum + (Number(inv.total_amount) || 0), 0));
  const paidRow = db.prepare(
    `SELECT COALESCE(SUM(p.amount), 0) AS total_paid
       FROM payments p
       JOIN documents d ON d.id = p.invoice_id
       WHERE d.customer_id = ? AND d.deleted_at IS NULL AND d.status NOT IN ('Cancelled', 'Rejected')`
  ).get(customerId);
  const adjRow = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN a.note_type = 'credit_note' THEN -a.total_amount ELSE a.total_amount END), 0) AS net_adj
       FROM adjustment_notes a
       JOIN documents d ON d.id = a.invoice_id
       WHERE d.customer_id = ? AND d.deleted_at IS NULL AND a.status != 'Cancelled'`
  ).get(customerId);
  const netInvoiced = Math.max(0, round2(totalInvoiced + (Number(adjRow.net_adj) || 0)));
  const totalPaid = round2(Number(paidRow.total_paid) || 0);
  const outstandingBalance = Math.max(0, round2(netInvoiced - totalPaid));
  const amcRow = db.prepare("SELECT COUNT(*) as cnt FROM amc_contracts WHERE customer_id = ? AND status IN ('Active', 'Pending Renewal')").get(customerId);
  const ticketRow = db.prepare("SELECT COUNT(*) as cnt FROM service_tickets WHERE customer_id = ? AND status NOT IN ('Resolved', 'Closed')").get(customerId);
  const latestDates = [
    ...docs.map((d) => d.updated_at)
  ].filter(Boolean);
  latestDates.sort((a, b) => a > b ? -1 : 1);
  return {
    totalQuotations: quotes.length,
    approvedQuotations: quotes.filter((q) => q.status === "Approved" || q.status === "Completed").length,
    totalInvoiced: netInvoiced,
    totalPaid,
    outstandingBalance,
    activeAmcs: amcRow.cnt,
    openTickets: ticketRow.cnt,
    lastInteraction: latestDates[0] || null
  };
}
async function handleCrmRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/customers/export" && method === "GET") {
    const user = requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare("SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY lower(name) ASC").all();
    const customers = rows.map(mapCustomerRow);
    const headers = [
      "id",
      "name",
      "category",
      "gstin",
      "pan",
      "contactPerson",
      "designation",
      "phone",
      "email",
      "secondaryContact",
      "city",
      "state",
      "stateCode",
      "billingAddress",
      "shippingAddress",
      "notes"
    ];
    const escapeCsv = (val) => {
      const str = String(val ?? "");
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.join(","),
      ...customers.map((c) => headers.map((h) => escapeCsv(c[h])).join(","))
    ];
    logAudit(user, "customers_exported", "customer", null, { count: customers.length }, ip);
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="craft-comfort-customers.csv"',
      "Cache-Control": "no-store"
    });
    res.end(lines.join("\r\n"));
    return true;
  }
  if (pathname === "/api/customers/import" && method === "POST") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const body = await readJsonBody(req);
    const records = Array.isArray(body.customers) ? body.customers : [];
    if (records.length === 0) {
      throw new HttpError(400, "No customer records provided for import.");
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let importedCount = 0;
    runInTransaction(() => {
      const insertStmt = db.prepare(
        `INSERT INTO customers (
          id, name, category, billing_address, shipping_address, gstin, pan, state, state_code,
          contact_person, designation, phone, email, secondary_contact, city, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const rec of records) {
        const name = String(rec.name || "").trim();
        if (!name) continue;
        const id = `CUST-${crypto7.randomUUID().slice(0, 8).toUpperCase()}`;
        const billing = String(rec.billingAddress || "").trim();
        const shipping = String(rec.shippingAddress || billing).trim();
        insertStmt.run(
          id,
          name,
          String(rec.category || "Commercial").trim(),
          billing,
          shipping,
          String(rec.gstin || "").trim().toUpperCase(),
          String(rec.pan || "").trim().toUpperCase(),
          String(rec.state || "Andhra Pradesh").trim(),
          String(rec.stateCode || "37").trim(),
          String(rec.contactPerson || "").trim(),
          String(rec.designation || "").trim(),
          String(rec.phone || "").trim(),
          String(rec.email || "").trim(),
          String(rec.secondaryContact || "").trim(),
          String(rec.city || "").trim(),
          String(rec.notes || "").trim(),
          now,
          now
        );
        importedCount++;
      }
    });
    logAudit(user, "customers_imported", "customer", null, { importedCount }, ip);
    sendJson(res, 201, { importedCount });
    return true;
  }
  if (pathname === "/api/customers") {
    if (method === "GET") {
      const user = requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const category = (url.searchParams.get("category") || "all").trim();
      const includeDeleted = url.searchParams.get("includeDeleted") === "true" && user.role === "Administrator";
      const db = getDb();
      const sql = includeDeleted ? "SELECT * FROM customers ORDER BY lower(name) ASC" : "SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY lower(name) ASC";
      const rows = db.prepare(sql).all();
      let customers = rows.map((r) => {
        const c = mapCustomerRow(r);
        return {
          ...c,
          crm: getCustomerCrmStats(c.id)
        };
      });
      if (category !== "all") {
        customers = customers.filter((c) => c.category === category);
      }
      if (search) {
        customers = customers.filter(
          (c) => c.name.toLowerCase().includes(search) || c.gstin.toLowerCase().includes(search) || c.pan.toLowerCase().includes(search) || c.phone.toLowerCase().includes(search) || c.city.toLowerCase().includes(search) || c.contactPerson.toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, customers);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim();
      if (!name) {
        throw new HttpError(400, "Customer name is required");
      }
      const id = `CUST-${crypto7.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const billing = String(body.billingAddress || "").trim();
      const shipping = String(body.shippingAddress || billing).trim();
      const db = getDb();
      db.prepare(
        `INSERT INTO customers (
          id, name, category, billing_address, shipping_address, gstin, pan, state, state_code,
          contact_person, designation, phone, email, secondary_contact, city, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        name,
        String(body.category || "Commercial").trim(),
        billing,
        shipping,
        String(body.gstin || "").trim().toUpperCase(),
        String(body.pan || "").trim().toUpperCase(),
        String(body.state || "Andhra Pradesh").trim(),
        String(body.stateCode || "37").trim(),
        String(body.contactPerson || "").trim(),
        String(body.designation || "").trim(),
        String(body.phone || "").trim(),
        String(body.email || "").trim(),
        String(body.secondaryContact || "").trim(),
        String(body.city || "").trim(),
        String(body.notes || "").trim(),
        now,
        now
      );
      logAudit(user, "customer_created", "customer", id, { name }, ip);
      const created = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      sendJson(res, 201, { ...mapCustomerRow(created), crm: getCustomerCrmStats(id) });
      return true;
    }
  }
  const restoreMatch = pathname.match(/^\/api\/customers\/([^/]+)\/restore$/);
  if (restoreMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(restoreMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Customer not found");
    db.prepare("UPDATE customers SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
    logAudit(admin, "customer_restored", "customer", id, { name: existing.name }, ip);
    const updated = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
    sendJson(res, 200, mapCustomerRow(updated));
    return true;
  }
  const custMatch = pathname.match(/^\/api\/customers\/([^/]+)$/);
  if (custMatch) {
    const id = decodeURIComponent(custMatch[1]);
    const db = getDb();
    if (method === "GET") {
      const user = requireAuth(ctx);
      const row = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      if (!row || row.deleted_at && user.role !== "Administrator") {
        throw new HttpError(404, "Customer not found");
      }
      const docs = db.prepare("SELECT * FROM documents WHERE customer_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC").all(id).map((r) => ({
        id: r.id,
        documentNumber: r.document_number,
        documentType: r.document_type,
        customerId: r.customer_id,
        customerName: r.customer_name,
        documentDate: r.document_date,
        validUntil: r.valid_until,
        totalAmount: Number(r.total_amount) || 0,
        gstAmount: Number(r.gst_amount) || 0,
        status: r.status,
        revisionNumber: r.revision_number || 1,
        data: (() => {
          try {
            return JSON.parse(r.data_json || "{}");
          } catch {
            return {};
          }
        })(),
        createdAt: r.created_at,
        updatedAt: r.updated_at
      }));
      const payments = db.prepare("SELECT * FROM payments WHERE customer_id = ? ORDER BY payment_date DESC").all(id).map((p) => ({
        id: p.id,
        invoiceId: p.invoice_id,
        customerId: p.customer_id,
        paymentDate: p.payment_date,
        amount: Number(p.amount) || 0,
        paymentMethod: p.payment_method,
        referenceNumber: p.reference_number,
        notes: p.notes,
        createdAt: p.created_at
      }));
      const contracts = db.prepare("SELECT * FROM amc_contracts WHERE customer_id = ? ORDER BY expiry_date DESC").all(id);
      const tickets = db.prepare("SELECT * FROM service_tickets WHERE customer_id = ? ORDER BY created_at DESC").all(id);
      const crmStats = getCustomerCrmStats(id);
      sendJson(res, 200, {
        customer: { ...mapCustomerRow(row), crm: crmStats },
        crm: crmStats,
        documents: docs,
        payments,
        amcContracts: contracts,
        contracts,
        serviceTickets: tickets,
        tickets
      });
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL").get(id);
      if (!existing) throw new HttpError(404, "Customer not found");
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim();
      if (!name) throw new HttpError(400, "Customer name is required");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `UPDATE customers SET
          name = ?, category = ?, billing_address = ?, shipping_address = ?, gstin = ?, pan = ?,
          state = ?, state_code = ?, contact_person = ?, designation = ?, phone = ?, email = ?,
          secondary_contact = ?, city = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        name,
        String(body.category || "Commercial").trim(),
        String(body.billingAddress || "").trim(),
        String(body.shippingAddress || "").trim(),
        String(body.gstin || "").trim().toUpperCase(),
        String(body.pan || "").trim().toUpperCase(),
        String(body.state || "Andhra Pradesh").trim(),
        String(body.stateCode || "37").trim(),
        String(body.contactPerson || "").trim(),
        String(body.designation || "").trim(),
        String(body.phone || "").trim(),
        String(body.email || "").trim(),
        String(body.secondaryContact || "").trim(),
        String(body.city || "").trim(),
        String(body.notes || "").trim(),
        now,
        id
      );
      logAudit(user, "customer_updated", "customer", id, { name }, ip);
      const updated = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      sendJson(res, 200, { ...mapCustomerRow(updated), crm: getCustomerCrmStats(id) });
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Customer not found");
      db.prepare("UPDATE customers SET deleted_at = ?, updated_at = ? WHERE id = ?").run(
        (/* @__PURE__ */ new Date()).toISOString(),
        (/* @__PURE__ */ new Date()).toISOString(),
        id
      );
      logAudit(admin, "customer_deleted", "customer", id, { name: existing.name }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  return false;
}

// server/routes/documentRoutes.ts
import crypto8 from "node:crypto";
var VALID_DOC_TYPES = /* @__PURE__ */ new Set(["quotation", "invoice", "amc"]);
var VALID_STATUSES = /* @__PURE__ */ new Set(["Draft", "Sent", "Approved", "Rejected", "Cancelled", "Completed"]);
var PRIVILEGED_STATUSES = /* @__PURE__ */ new Set(["Approved", "Rejected", "Cancelled"]);
var ISSUED_STATUSES = /* @__PURE__ */ new Set(["Sent", "Approved", "Completed"]);
function computeInvoicePaymentSummary(row) {
  if (row.document_type !== "invoice") return void 0;
  const db = getDb();
  const paidRow = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?").get(row.id);
  const adjRow = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN note_type = 'credit_note' THEN -total_amount ELSE total_amount END), 0) AS net_adj
       FROM adjustment_notes WHERE invoice_id = ? AND status != 'Cancelled'`
  ).get(row.id);
  const grossAmount = round2(Number(row.total_amount) || 0);
  const netAdjustments = round2(Number(adjRow.net_adj) || 0);
  const netTotal = Math.max(0, round2(grossAmount + netAdjustments));
  const amountReceived = round2(Number(paidRow.total_paid) || 0);
  const outstandingBalance = Math.max(0, round2(netTotal - amountReceived));
  let paymentStatus = "Unpaid";
  if (row.status === "Cancelled" || row.status === "Rejected") {
    paymentStatus = "Cancelled";
  } else if (outstandingBalance <= 0.01 && netTotal > 0) {
    paymentStatus = "Paid";
  } else if (amountReceived > 0 && outstandingBalance > 0.01) {
    paymentStatus = "Partially Paid";
  } else if (row.due_date) {
    const due = parseFlexibleDate(row.due_date);
    const today = /* @__PURE__ */ new Date();
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (due && due < todayMidnight && outstandingBalance > 0.01) {
      paymentStatus = "Overdue";
    }
  }
  return {
    invoiceAmount: grossAmount,
    netAdjustments,
    netInvoiceTotal: netTotal,
    amountReceived,
    outstandingBalance,
    paymentStatus
  };
}
function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function mapDocumentRow(row) {
  const parsedData = safeParseJson(row.data_json, {});
  const parsedGst = safeParseJson(row.gst_details_json, {});
  const companySnapshot = row.company_snapshot_json ? safeParseJson(row.company_snapshot_json, null) : null;
  return {
    id: row.id,
    documentNumber: row.document_number,
    documentType: row.document_type,
    customerId: row.customer_id,
    customerName: row.customer_name,
    documentDate: row.document_date,
    validUntil: row.valid_until,
    dueDate: row.due_date || null,
    totalAmount: round2(Number(row.total_amount) || 0),
    gstAmount: round2(Number(row.gst_amount) || 0),
    discountAmount: round2(Number(row.discount_amount) || 0),
    additionalCharges: round2(Number(row.additional_charges) || 0),
    roundOff: round2(Number(row.round_off) || 0),
    gstDetails: parsedGst,
    status: row.status,
    revisionNumber: Number(row.revision_number) || 1,
    parentDocumentId: row.parent_document_id || null,
    convertedToId: row.converted_to_id || null,
    companySnapshot,
    paymentSummary: computeInvoicePaymentSummary(row),
    data: parsedData,
    createdBy: row.created_by || null,
    deletedAt: row.deleted_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function getCurrentCompanySnapshotJson() {
  const db = getDb();
  const row = db.prepare("SELECT data_json FROM company_settings WHERE id = 1").get();
  return row?.data_json || "{}";
}
function recordDocHistory(documentId, action, previousStatus, newStatus, note) {
  const db = getDb();
  db.prepare(
    `INSERT INTO document_history (document_id, action, previous_status, new_status, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(documentId, action, previousStatus, newStatus, note, (/* @__PURE__ */ new Date()).toISOString());
}
async function handleDocumentRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/documents") {
    if (method === "GET") {
      const user = requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const docType = url.searchParams.get("documentType") || "all";
      const status = url.searchParams.get("status") || "all";
      const customerId = url.searchParams.get("customerId") || "";
      const dateFrom = url.searchParams.get("dateFrom") || "";
      const dateTo = url.searchParams.get("dateTo") || "";
      const includeDeleted = url.searchParams.get("includeDeleted") === "true" && user.role === "Administrator";
      const db = getDb();
      const sql = includeDeleted ? "SELECT * FROM documents ORDER BY updated_at DESC" : "SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC";
      const rows = db.prepare(sql).all();
      let docs = rows.map(mapDocumentRow);
      if (docType !== "all" && VALID_DOC_TYPES.has(docType)) {
        docs = docs.filter((d) => d.documentType === docType);
      }
      if (status !== "all" && VALID_STATUSES.has(status)) {
        docs = docs.filter((d) => d.status === status);
      }
      if (customerId) {
        docs = docs.filter((d) => d.customerId === customerId);
      }
      if (search) {
        docs = docs.filter(
          (d) => d.documentNumber.toLowerCase().includes(search) || d.customerName.toLowerCase().includes(search) || JSON.stringify(d.data).toLowerCase().includes(search)
        );
      }
      if (dateFrom || dateTo) {
        const fromDt = parseFlexibleDate(dateFrom);
        const toDt = parseFlexibleDate(dateTo);
        if (toDt) toDt.setHours(23, 59, 59, 999);
        docs = docs.filter((d) => {
          const docDt = parseFlexibleDate(d.documentDate) || new Date(d.createdAt);
          if (fromDt && docDt < fromDt) return false;
          if (toDt && docDt > toDt) return false;
          return true;
        });
      }
      sendJson(res, 200, docs);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const documentType = String(body.documentType || "");
      const documentNumber = String(body.documentNumber || "").trim();
      const status = String(body.status || "Draft");
      if (!VALID_DOC_TYPES.has(documentType)) {
        throw new HttpError(400, "Invalid documentType");
      }
      if (!documentNumber) {
        throw new HttpError(400, "Document number is required");
      }
      if (!VALID_STATUSES.has(status)) {
        throw new HttpError(400, "Invalid document status");
      }
      if (PRIVILEGED_STATUSES.has(status) && user.role === "Staff") {
        throw new HttpError(403, `Forbidden: Staff cannot directly set status to ${status}`);
      }
      const db = getDb();
      const customerId = body.customerId ? String(body.customerId) : null;
      const id = `DOC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const snapshotJson = ISSUED_STATUSES.has(status) ? getCurrentCompanySnapshotJson() : null;
      runInTransaction(() => {
        const duplicate = db.prepare("SELECT id FROM documents WHERE document_type = ? AND document_number = ?").get(documentType, documentNumber);
        if (duplicate) {
          throw new HttpError(
            409,
            `Document number "${documentNumber}" already exists for ${documentType}. Please use a unique number.`
          );
        }
        if (customerId) {
          const custExists = db.prepare("SELECT id FROM customers WHERE id = ?").get(customerId);
          if (!custExists) {
            throw new HttpError(400, "Referenced customerId does not exist");
          }
        }
        db.prepare(
          `INSERT INTO documents (
            id, document_number, document_type, customer_id, customer_name,
            document_date, valid_until, due_date, total_amount, gst_amount,
            discount_amount, additional_charges, round_off, gst_details_json,
            status, revision_number, company_snapshot_json, data_json, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
        ).run(
          id,
          documentNumber,
          documentType,
          customerId,
          String(body.customerName || "").trim(),
          String(body.documentDate || "").trim(),
          body.validUntil ? String(body.validUntil).trim() : null,
          body.dueDate ? String(body.dueDate).trim() : null,
          round2(Number(body.totalAmount) || 0),
          round2(Number(body.gstAmount) || 0),
          round2(Number(body.discountAmount) || 0),
          round2(Number(body.additionalCharges) || 0),
          round2(Number(body.roundOff) || 0),
          JSON.stringify(body.gstDetails || {}),
          status,
          snapshotJson,
          JSON.stringify(body.data || {}),
          user.username,
          now,
          now
        );
        db.prepare(
          `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
           VALUES (?, 1, ?, ?, ?, ?, ?)`
        ).run(
          id,
          round2(Number(body.totalAmount) || 0),
          JSON.stringify(body.data || {}),
          "Initial version",
          user.username,
          now
        );
        bumpSequencePast(documentType, documentNumber);
        recordDocHistory(id, "created", null, status, `Created ${documentType} ${documentNumber} by ${user.username}`);
      });
      logAudit(user, "document_created", documentType, id, { documentNumber, status }, ip);
      const created = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      sendJson(res, 201, mapDocumentRow(created));
      return true;
    }
  }
  const convertMatch = pathname.match(/^\/api\/documents\/([^/]+)\/convert-to-invoice$/);
  if (convertMatch && method === "POST") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const quoteId = decodeURIComponent(convertMatch[1]);
    const db = getDb();
    const quoteRow = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(quoteId);
    if (!quoteRow) throw new HttpError(404, "Quotation not found");
    if (quoteRow.document_type !== "quotation") {
      throw new HttpError(400, "Only quotations can be converted into a Tax Invoice.");
    }
    const qData = JSON.parse(quoteRow.data_json || "{}");
    const newInvoiceId = `DOC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const todayFormatted = (/* @__PURE__ */ new Date()).toLocaleDateString("en-GB").replace(/\//g, "-");
    const cust = quoteRow.customer_id ? db.prepare("SELECT * FROM customers WHERE id = ?").get(quoteRow.customer_id) : null;
    const companyJson = getCurrentCompanySnapshotJson();
    const companyObj = JSON.parse(companyJson);
    const companyStateCode = String(companyObj.stateCode || "37").trim();
    const custStateCode = String(cust?.state_code || qData.customer?.stateCode || "37").trim();
    const isInterState = Boolean(custStateCode && companyStateCode && custStateCode !== companyStateCode);
    let createdInvoiceRow;
    runInTransaction(() => {
      const freshQuote = db.prepare("SELECT converted_to_id FROM documents WHERE id = ? AND deleted_at IS NULL").get(quoteId);
      if (!freshQuote) {
        throw new HttpError(404, "Quotation not found");
      }
      if (freshQuote.converted_to_id) {
        const existingInv = db.prepare("SELECT id, document_number, status FROM documents WHERE id = ? AND deleted_at IS NULL AND status != 'Cancelled'").get(freshQuote.converted_to_id);
        if (existingInv) {
          throw new HttpError(
            409,
            `Quotation is already converted to Tax Invoice "${existingInv.document_number}".`
          );
        }
      }
      const { documentNumber } = getNextAvailableDocumentNumber("invoice");
      const eqItems = Array.isArray(qData.equipmentItems) ? qData.equipmentItems : [];
      const rawRate = qData.gstInclusiveRate;
      const gstRate = rawRate !== void 0 && rawRate !== null && rawRate !== "" && Number.isFinite(Number(rawRate)) ? Math.max(0, Number(rawRate)) : 18;
      const invoiceItems = eqItems.map((item, idx) => {
        const qty = item.quantity !== void 0 && item.quantity !== null && String(item.quantity) !== "" ? Math.max(0, Number(item.quantity) || 0) : 1;
        const hasSpl = item.specialPrice !== void 0 && item.specialPrice !== null && String(item.specialPrice) !== "";
        const inclusiveUnit = hasSpl ? Number(item.specialPrice) || 0 : Number(item.price) || 0;
        const baseRate = round2(inclusiveUnit / (1 + gstRate / 100));
        return {
          id: `item-conv-${idx + 1}-${Date.now()}`,
          sNo: idx + 1,
          description: item.description || "HVAC Equipment",
          hsn: "84151010",
          gstRate,
          uom: "Nos",
          quantity: qty,
          rate: baseRate,
          amount: round2(qty * baseRate)
        };
      });
      const subtotal = round2(invoiceItems.reduce((sum, i) => sum + i.amount, 0));
      let cgstAmount = 0;
      let sgstAmount = 0;
      let igstAmount = 0;
      for (const i of invoiceItems) {
        if (isInterState) {
          igstAmount = round2(igstAmount + round2(i.amount * i.gstRate / 100));
        } else {
          cgstAmount = round2(cgstAmount + round2(i.amount * (i.gstRate / 2) / 100));
          sgstAmount = round2(sgstAmount + round2(i.amount * (i.gstRate / 2) / 100));
        }
      }
      const gstTotal = round2(cgstAmount + sgstAmount + igstAmount);
      const discountAmount = round2(Number(quoteRow.discount_amount) || 0);
      const additionalCharges = round2(Number(quoteRow.additional_charges) || 0);
      const rawTotal = Math.max(0, round2(subtotal - discountAmount + additionalCharges + gstTotal));
      const quoteTotal = round2(Number(quoteRow.total_amount) || rawTotal);
      const diff = round2(quoteTotal - rawTotal);
      const autoRoundOff = Math.abs(diff) > 0 && Math.abs(diff) <= 1 ? diff : 0;
      const grandTotal = Math.max(0, round2(rawTotal + autoRoundOff));
      const invoiceData = {
        id: newInvoiceId,
        invoiceNumber: documentNumber,
        date: todayFormatted,
        dueDate: "",
        poReference: `Converted from ${quoteRow.document_number}`,
        isInterState,
        customerId: quoteRow.customer_id || void 0,
        parentQuotationId: quoteRow.id,
        billedTo: {
          name: cust?.name || qData.customer?.name || quoteRow.customer_name,
          address: cust?.billing_address || qData.customer?.address || "",
          phone: cust?.phone || qData.customer?.phone || "",
          city: cust?.city || qData.customer?.city || "",
          state: cust?.state || qData.customer?.state || "Andhra Pradesh",
          stateCode: custStateCode,
          gstin: cust?.gstin || qData.customer?.gstin || ""
        },
        shippedTo: {
          name: cust?.name || qData.customer?.name || quoteRow.customer_name,
          address: cust?.shipping_address || cust?.billing_address || qData.customer?.address || "",
          phone: cust?.phone || qData.customer?.phone || "",
          city: cust?.city || qData.customer?.city || "",
          state: cust?.state || qData.customer?.state || "Andhra Pradesh",
          stateCode: custStateCode,
          gstin: cust?.gstin || qData.customer?.gstin || ""
        },
        items: invoiceItems,
        discountAmount,
        additionalCharges,
        roundOff: autoRoundOff,
        authorizedSignatoryText: `for ${companyObj.name || "CRAFTCOMFORT"}`
      };
      db.prepare(
        `INSERT INTO documents (
          id, document_number, document_type, customer_id, customer_name,
          document_date, total_amount, gst_amount, discount_amount, additional_charges,
          round_off, gst_details_json, status, revision_number, parent_document_id,
          data_json, created_by, created_at, updated_at
        ) VALUES (?, ?, 'invoice', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 1, ?, ?, ?, ?, ?)`
      ).run(
        newInvoiceId,
        documentNumber,
        quoteRow.customer_id,
        quoteRow.customer_name,
        todayFormatted,
        grandTotal,
        gstTotal,
        discountAmount,
        additionalCharges,
        autoRoundOff,
        JSON.stringify({ isInterState, subtotal, cgstAmount, sgstAmount, igstAmount, totalGst: gstTotal }),
        quoteRow.id,
        JSON.stringify(invoiceData),
        user.username,
        now,
        now
      );
      db.prepare(
        `UPDATE documents SET converted_to_id = ?, status = 'Completed', updated_at = ? WHERE id = ?`
      ).run(newInvoiceId, now, quoteRow.id);
      bumpSequencePast("invoice", documentNumber);
      recordDocHistory(
        quoteRow.id,
        "converted_to_invoice",
        quoteRow.status,
        "Completed",
        `Converted to Tax Invoice ${documentNumber}`
      );
      recordDocHistory(
        newInvoiceId,
        "created_from_quotation",
        null,
        "Draft",
        `Created from Quotation ${quoteRow.document_number}`
      );
      createdInvoiceRow = db.prepare("SELECT * FROM documents WHERE id = ?").get(newInvoiceId);
    });
    logAudit(
      user,
      "quotation_converted_to_invoice",
      "quotation",
      quoteRow.id,
      { quotationNumber: quoteRow.document_number, invoiceId: newInvoiceId },
      ip
    );
    sendJson(res, 201, mapDocumentRow(createdInvoiceRow));
    return true;
  }
  const reviseMatch = pathname.match(/^\/api\/documents\/([^/]+)\/revise$/);
  if (reviseMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(reviseMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    if (PRIVILEGED_STATUSES.has(existing.status) && user.role === "Staff") {
      throw new HttpError(403, `Forbidden: Staff cannot revise a document with status ${existing.status}`);
    }
    const body = await readJsonBody(req);
    const nextRev = (Number(existing.revision_number) || 1) + 1;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    runInTransaction(() => {
      const updatedData = body.data ?? JSON.parse(existing.data_json || "{}");
      updatedData.revisionNumber = nextRev;
      const totalAmount = body.totalAmount !== void 0 ? round2(Number(body.totalAmount) || 0) : existing.total_amount;
      db.prepare(
        `UPDATE documents SET
          revision_number = ?, total_amount = ?, gst_amount = ?,
          discount_amount = ?, additional_charges = ?, round_off = ?,
          valid_until = ?, data_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextRev,
        totalAmount,
        body.gstAmount !== void 0 ? round2(Number(body.gstAmount) || 0) : existing.gst_amount,
        body.discountAmount !== void 0 ? round2(Number(body.discountAmount) || 0) : existing.discount_amount,
        body.additionalCharges !== void 0 ? round2(Number(body.additionalCharges) || 0) : existing.additional_charges,
        body.roundOff !== void 0 ? round2(Number(body.roundOff) || 0) : existing.round_off,
        body.validUntil !== void 0 ? body.validUntil : existing.valid_until,
        JSON.stringify(updatedData),
        now,
        id
      );
      db.prepare(
        `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        nextRev,
        totalAmount,
        JSON.stringify(updatedData),
        String(body.changeSummary || `Revision #${nextRev}`),
        user.username,
        now
      );
      recordDocHistory(
        id,
        "revision_created",
        existing.status,
        existing.status,
        `Saved Revision #${nextRev}: ${String(body.changeSummary || "Updated commercial terms")}`
      );
    });
    logAudit(user, "document_revised", existing.document_type, id, { revisionNumber: nextRev }, ip);
    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }
  const docRestoreMatch = pathname.match(/^\/api\/documents\/([^/]+)\/restore$/);
  if (docRestoreMatch && method === "POST") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(docRestoreMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    db.prepare("UPDATE documents SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(
      (/* @__PURE__ */ new Date()).toISOString(),
      id
    );
    recordDocHistory(id, "restored", existing.status, existing.status, `Restored by ${admin.username}`);
    logAudit(admin, "document_restored", existing.document_type, id, { documentNumber: existing.document_number }, ip);
    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }
  const docMatch = pathname.match(/^\/api\/documents\/([^/]+)$/);
  if (docMatch) {
    const id = decodeURIComponent(docMatch[1]);
    const db = getDb();
    if (method === "GET") {
      const user = requireAuth(ctx);
      const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      if (!row || row.deleted_at && user.role !== "Administrator") {
        throw new HttpError(404, "Document not found");
      }
      const history = db.prepare("SELECT * FROM document_history WHERE document_id = ? ORDER BY id DESC").all(id).map((h) => ({
        id: h.id,
        documentId: h.document_id,
        action: h.action,
        previousStatus: h.previous_status,
        newStatus: h.new_status,
        note: h.note,
        createdAt: h.created_at
      }));
      const revisions = db.prepare("SELECT * FROM document_revisions WHERE document_id = ? ORDER BY revision_number DESC").all(id).map((r) => ({
        id: r.id,
        documentId: r.document_id,
        revisionNumber: r.revision_number,
        totalAmount: round2(Number(r.total_amount) || 0),
        data: safeParseJson(r.data_json, {}),
        changeSummary: r.change_summary,
        createdBy: r.created_by,
        createdAt: r.created_at
      }));
      sendJson(res, 200, { document: mapDocumentRow(row), history, revisions });
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
      if (!existing) throw new HttpError(404, "Document not found");
      const body = await readJsonBody(req);
      if (body.expectedUpdatedAt && String(body.expectedUpdatedAt) !== String(existing.updated_at)) {
        throw new HttpError(
          409,
          'This document was modified in another session or tab since you opened it. Please reopen the latest version or use "Save As New" to avoid overwriting changes.'
        );
      }
      const documentNumber = String(body.documentNumber || existing.document_number).trim();
      const status = String(body.status || existing.status);
      if (!documentNumber) throw new HttpError(400, "Document number is required");
      if (!VALID_STATUSES.has(status)) throw new HttpError(400, "Invalid status");
      if ((PRIVILEGED_STATUSES.has(status) || PRIVILEGED_STATUSES.has(existing.status)) && user.role === "Staff") {
        throw new HttpError(403, `Forbidden: Staff cannot modify or set privileged status (${existing.status} -> ${status})`);
      }
      const customerId = body.customerId !== void 0 ? body.customerId ? String(body.customerId) : null : existing.customer_id;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const wasIssuedQuote = existing.document_type === "quotation" && ISSUED_STATUSES.has(existing.status);
      let nextRev = Number(existing.revision_number) || 1;
      if (wasIssuedQuote && body.data !== void 0) {
        nextRev += 1;
      }
      let snapshotJson = existing.company_snapshot_json;
      if (!snapshotJson && ISSUED_STATUSES.has(status)) {
        snapshotJson = getCurrentCompanySnapshotJson();
      }
      runInTransaction(() => {
        const duplicate = db.prepare("SELECT id FROM documents WHERE document_type = ? AND document_number = ? AND id != ?").get(existing.document_type, documentNumber, id);
        if (duplicate) {
          throw new HttpError(
            409,
            `Document number "${documentNumber}" is already assigned to another ${existing.document_type}.`
          );
        }
        const nextTotal = body.totalAmount !== void 0 ? round2(Number(body.totalAmount) || 0) : existing.total_amount;
        const nextData = body.data !== void 0 ? body.data : JSON.parse(existing.data_json || "{}");
        if (wasIssuedQuote && body.data !== void 0) {
          nextData.revisionNumber = nextRev;
        }
        db.prepare(
          `UPDATE documents SET
            document_number = ?, customer_id = ?, customer_name = ?,
            document_date = ?, valid_until = ?, due_date = ?,
            total_amount = ?, gst_amount = ?, discount_amount = ?,
            additional_charges = ?, round_off = ?, gst_details_json = ?,
            status = ?, revision_number = ?, company_snapshot_json = ?,
            data_json = ?, updated_at = ?
           WHERE id = ?`
        ).run(
          documentNumber,
          customerId,
          String(body.customerName ?? existing.customer_name).trim(),
          String(body.documentDate ?? existing.document_date).trim(),
          body.validUntil !== void 0 ? body.validUntil ? String(body.validUntil).trim() : null : existing.valid_until,
          body.dueDate !== void 0 ? body.dueDate ? String(body.dueDate).trim() : null : existing.due_date,
          nextTotal,
          body.gstAmount !== void 0 ? round2(Number(body.gstAmount) || 0) : existing.gst_amount,
          body.discountAmount !== void 0 ? round2(Number(body.discountAmount) || 0) : existing.discount_amount,
          body.additionalCharges !== void 0 ? round2(Number(body.additionalCharges) || 0) : existing.additional_charges,
          body.roundOff !== void 0 ? round2(Number(body.roundOff) || 0) : existing.round_off,
          body.gstDetails !== void 0 ? JSON.stringify(body.gstDetails) : existing.gst_details_json,
          status,
          nextRev,
          snapshotJson,
          JSON.stringify(nextData),
          now,
          id
        );
        if (wasIssuedQuote && body.data !== void 0) {
          db.prepare(
            `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            nextRev,
            nextTotal,
            JSON.stringify(nextData),
            `Auto-saved Revision #${nextRev} on issued quotation update`,
            user.username,
            now
          );
        }
        if (status !== existing.status) {
          recordDocHistory(
            id,
            "status_changed",
            existing.status,
            status,
            `Status updated to ${status} by ${user.username}`
          );
        } else {
          recordDocHistory(
            id,
            "updated",
            existing.status,
            status,
            `Updated ${existing.document_type} ${documentNumber} by ${user.username}`
          );
        }
      });
      logAudit(user, "document_updated", existing.document_type, id, { documentNumber, status }, ip);
      const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      sendJson(res, 200, mapDocumentRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Document not found");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare("UPDATE documents SET deleted_at = ?, updated_at = ? WHERE id = ?").run(now, now, id);
      recordDocHistory(id, "deleted", existing.status, existing.status, `Soft-deleted by ${admin.username}`);
      logAudit(admin, "document_deleted", existing.document_type, id, { documentNumber: existing.document_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  const statusMatch = pathname.match(/^\/api\/documents\/([^/]+)\/status$/);
  if (statusMatch && method === "PATCH") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(statusMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    const body = await readJsonBody(req);
    const status = String(body.status || "");
    if (!VALID_STATUSES.has(status)) throw new HttpError(400, "Invalid status value");
    if ((PRIVILEGED_STATUSES.has(status) || PRIVILEGED_STATUSES.has(existing.status)) && user.role === "Staff") {
      throw new HttpError(403, `Forbidden: Staff cannot change status (${existing.status} -> ${status})`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const snapshotJson = !existing.company_snapshot_json && ISSUED_STATUSES.has(status) ? getCurrentCompanySnapshotJson() : existing.company_snapshot_json;
    runInTransaction(() => {
      db.prepare("UPDATE documents SET status = ?, company_snapshot_json = ?, updated_at = ? WHERE id = ?").run(
        status,
        snapshotJson,
        now,
        id
      );
      recordDocHistory(
        id,
        "status_changed",
        existing.status,
        status,
        body.note ? String(body.note) : `Changed status from ${existing.status} to ${status} (${user.username})`
      );
    });
    logAudit(user, "document_status_changed", existing.document_type, id, { from: existing.status, to: status }, ip);
    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    sendJson(res, 200, mapDocumentRow(updated));
    return true;
  }
  const dupMatch = pathname.match(/^\/api\/documents\/([^/]+)\/duplicate$/);
  if (dupMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(dupMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    const docType = existing.document_type;
    const newId = `DOC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let clonedDoc;
    runInTransaction(() => {
      const { documentNumber } = getNextAvailableDocumentNumber(docType);
      const parsedData = JSON.parse(existing.data_json);
      if (docType === "quotation") parsedData.quotationNumber = documentNumber;
      else if (docType === "invoice") parsedData.invoiceNumber = documentNumber;
      else parsedData.amcNumber = documentNumber;
      parsedData.id = newId;
      parsedData.revisionNumber = 1;
      db.prepare(
        `INSERT INTO documents (
          id, document_number, document_type, customer_id, customer_name,
          document_date, valid_until, due_date, total_amount, gst_amount,
          discount_amount, additional_charges, round_off, gst_details_json,
          status, revision_number, data_json, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 1, ?, ?, ?, ?)`
      ).run(
        newId,
        documentNumber,
        docType,
        existing.customer_id,
        existing.customer_name,
        existing.document_date,
        existing.valid_until,
        existing.due_date,
        existing.total_amount,
        existing.gst_amount,
        existing.discount_amount,
        existing.additional_charges,
        existing.round_off,
        existing.gst_details_json,
        JSON.stringify(parsedData),
        user.username,
        now,
        now
      );
      db.prepare(
        `INSERT INTO document_revisions (document_id, revision_number, total_amount, data_json, change_summary, created_by, created_at)
         VALUES (?, 1, ?, ?, ?, ?, ?)`
      ).run(
        newId,
        existing.total_amount,
        JSON.stringify(parsedData),
        `Duplicated from ${existing.document_number}`,
        user.username,
        now
      );
      bumpSequencePast(docType, documentNumber);
      recordDocHistory(newId, "duplicated", null, "Draft", `Duplicated from ${existing.document_number}`);
      clonedDoc = db.prepare("SELECT * FROM documents WHERE id = ?").get(newId);
    });
    logAudit(user, "document_duplicated", docType, newId, { sourceId: id }, ip);
    sendJson(res, 201, mapDocumentRow(clonedDoc));
    return true;
  }
  const histMatch = pathname.match(/^\/api\/documents\/([^/]+)\/history$/);
  if (histMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(histMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT status FROM documents WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!existing) throw new HttpError(404, "Document not found");
    const body = await readJsonBody(req);
    recordDocHistory(
      id,
      String(body.action || "exported"),
      existing.status,
      existing.status,
      body.note ? `${String(body.note)} (${user.username})` : `By ${user.username}`
    );
    sendJson(res, 201, { logged: true });
    return true;
  }
  return false;
}

// server/routes/financeRoutes.ts
import crypto9 from "node:crypto";
function mapPaymentRow(row) {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number || "",
    customerId: row.customer_id,
    customerName: row.customer_name || "",
    paymentDate: row.payment_date,
    amount: round2(Number(row.amount) || 0),
    paymentMethod: row.payment_method,
    referenceNumber: row.reference_number || "",
    notes: row.notes || "",
    recordedBy: row.recorded_by || null,
    createdAt: row.created_at
  };
}
function mapAdjustmentNoteRow(row) {
  return {
    id: row.id,
    noteNumber: row.note_number,
    noteType: row.note_type,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number || "",
    customerId: row.customer_id,
    customerName: row.customer_name || "",
    noteDate: row.note_date,
    reason: row.reason,
    subtotal: round2(Number(row.subtotal) || 0),
    gstAmount: round2(Number(row.gst_amount) || 0),
    totalAmount: round2(Number(row.total_amount) || 0),
    isInterState: Boolean(row.is_inter_state),
    items: (() => {
      try {
        return JSON.parse(row.items_json || "[]");
      } catch {
        return [];
      }
    })(),
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at
  };
}
async function handleFinanceRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/payments") {
    if (method === "GET") {
      requireAuth(ctx);
      const invoiceId = url.searchParams.get("invoiceId") || "";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare(
        `SELECT p.*, d.document_number AS invoice_number, d.customer_name
           FROM payments p
           JOIN documents d ON d.id = p.invoice_id
           WHERE d.deleted_at IS NULL
           ORDER BY p.payment_date DESC, p.created_at DESC`
      ).all();
      let list = rows.map(mapPaymentRow);
      if (invoiceId) list = list.filter((p) => p.invoiceId === invoiceId);
      if (customerId) list = list.filter((p) => p.customerId === customerId);
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const invoiceId = String(body.invoiceId || "").trim();
      const amount = round2(Number(body.amount));
      const paymentDate = String(body.paymentDate || "").trim();
      const paymentMethod = String(body.paymentMethod || "NEFT / RTGS").trim();
      const referenceNumber = String(body.referenceNumber || "").trim();
      const notes = String(body.notes || "").trim();
      if (!invoiceId) throw new HttpError(400, "invoiceId is required");
      if (!paymentDate) throw new HttpError(400, "paymentDate is required");
      if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "Payment amount must be greater than 0");
      const db = getDb();
      const id = `PAY-${crypto9.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let invoiceNumber = "";
      runInTransaction(() => {
        const inv = db.prepare("SELECT * FROM documents WHERE id = ? AND document_type = 'invoice' AND deleted_at IS NULL").get(invoiceId);
        if (!inv) throw new HttpError(404, "Tax invoice not found");
        if (inv.status === "Cancelled" || inv.status === "Rejected") {
          throw new HttpError(400, "Cannot record payment against a cancelled or rejected invoice.");
        }
        const paidRow = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total_paid FROM payments WHERE invoice_id = ?").get(invoiceId);
        const adjRow = db.prepare(
          `SELECT COALESCE(SUM(CASE WHEN note_type = 'credit_note' THEN -total_amount ELSE total_amount END), 0) AS net_adj
             FROM adjustment_notes WHERE invoice_id = ? AND status != 'Cancelled'`
        ).get(invoiceId);
        const netTotal = Math.max(0, round2(Number(inv.total_amount) + Number(adjRow.net_adj)));
        const alreadyPaid = round2(Number(paidRow.total_paid));
        const remaining = round2(netTotal - alreadyPaid);
        if (amount > remaining + 0.01) {
          throw new HttpError(
            400,
            `Payment amount \u20B9${amount} exceeds remaining invoice balance \u20B9${Math.max(0, remaining)}.`
          );
        }
        invoiceNumber = inv.document_number;
        db.prepare(
          `INSERT INTO payments (
            id, invoice_id, customer_id, payment_date, amount,
            payment_method, reference_number, notes, recorded_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          invoiceId,
          inv.customer_id || null,
          paymentDate,
          amount,
          paymentMethod,
          referenceNumber,
          notes,
          user.username,
          now
        );
        db.prepare(
          `INSERT INTO document_history (document_id, action, previous_status, new_status, note, created_at)
           VALUES (?, 'payment_recorded', ?, ?, ?, ?)`
        ).run(
          invoiceId,
          inv.status,
          inv.status,
          `Recorded payment ${id}: \u20B9${amount} via ${paymentMethod}${referenceNumber ? ` (Ref: ${referenceNumber})` : ""}`,
          now
        );
      });
      logAudit(user, "payment_recorded", "payment", id, { invoiceId, invoiceNumber, amount }, ip);
      const created = db.prepare(
        `SELECT p.*, d.document_number AS invoice_number, d.customer_name
           FROM payments p
           JOIN documents d ON d.id = p.invoice_id
           WHERE p.id = ?`
      ).get(id);
      sendJson(res, 201, mapPaymentRow(created));
      return true;
    }
  }
  const payDeleteMatch = pathname.match(/^\/api\/payments\/([^/]+)$/);
  if (payDeleteMatch && method === "DELETE") {
    const admin = requireRole(ctx, ["Administrator"]);
    const id = decodeURIComponent(payDeleteMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM payments WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Payment record not found");
    runInTransaction(() => {
      db.prepare("DELETE FROM payments WHERE id = ?").run(id);
      db.prepare(
        `INSERT INTO document_history (document_id, action, note, created_at)
         VALUES (?, 'payment_deleted', ?, ?)`
      ).run(existing.invoice_id, `Payment ${id} (\u20B9${existing.amount}) removed by ${admin.username}`, (/* @__PURE__ */ new Date()).toISOString());
    });
    logAudit(admin, "payment_deleted", "payment", id, { invoiceId: existing.invoice_id, amount: existing.amount }, ip);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }
  if (pathname === "/api/adjustment-notes") {
    if (method === "GET") {
      requireAuth(ctx);
      const invoiceId = url.searchParams.get("invoiceId") || "";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare(
        `SELECT a.*, d.document_number AS invoice_number
           FROM adjustment_notes a
           JOIN documents d ON d.id = a.invoice_id
           WHERE d.deleted_at IS NULL
           ORDER BY a.created_at DESC`
      ).all();
      let list = rows.map(mapAdjustmentNoteRow);
      if (invoiceId) list = list.filter((a) => a.invoiceId === invoiceId);
      if (customerId) list = list.filter((a) => a.customerId === customerId);
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireRole(ctx, ["Administrator", "Manager"]);
      const body = await readJsonBody(req);
      const noteType = String(body.noteType || "");
      const invoiceId = String(body.invoiceId || "").trim();
      const noteDate = String(body.noteDate || "").trim();
      const reason = String(body.reason || "").trim();
      const items = Array.isArray(body.items) ? body.items : [];
      if (noteType !== "credit_note" && noteType !== "debit_note") {
        throw new HttpError(400, "noteType must be credit_note or debit_note");
      }
      if (!invoiceId || !noteDate || !reason) {
        throw new HttpError(400, "invoiceId, noteDate, and reason are required");
      }
      const db = getDb();
      const inv = db.prepare("SELECT * FROM documents WHERE id = ? AND document_type = 'invoice' AND deleted_at IS NULL").get(invoiceId);
      if (!inv) throw new HttpError(404, "Target invoice not found");
      if (inv.status === "Cancelled" || inv.status === "Rejected") {
        throw new HttpError(400, "Cannot issue Credit/Debit Note against a cancelled or rejected invoice.");
      }
      let subtotal = 0;
      let gstAmount = 0;
      const normalizedItems = items.map((item, idx) => {
        const qty = item.quantity !== void 0 && item.quantity !== null && String(item.quantity) !== "" ? Number(item.quantity) : 1;
        const rate = round2(Number(item.rate) || 0);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) {
          throw new HttpError(400, "Adjustment item quantity must be positive and rate cannot be negative.");
        }
        const rawGstRate = item.gstRate;
        const gstRate = rawGstRate !== void 0 && rawGstRate !== null && String(rawGstRate) !== "" && Number(rawGstRate) >= 0 ? Number(rawGstRate) : 18;
        const lineSub = round2(qty * rate);
        const lineGst = round2(lineSub * gstRate / 100);
        subtotal = round2(subtotal + lineSub);
        gstAmount = round2(gstAmount + lineGst);
        return {
          sNo: idx + 1,
          description: String(item.description || ""),
          hsn: String(item.hsn || "84151010"),
          gstRate,
          quantity: qty,
          rate,
          amount: lineSub
        };
      });
      if (normalizedItems.length === 0) {
        subtotal = round2(Number(body.subtotal) || 0);
        gstAmount = round2(Number(body.gstAmount) || 0);
        if (subtotal < 0 || gstAmount < 0) {
          throw new HttpError(400, "Adjustment subtotal and GST cannot be negative.");
        }
      }
      const totalAmount = round2(subtotal + gstAmount);
      if (totalAmount <= 0) {
        throw new HttpError(400, "Adjustment note total must be greater than 0");
      }
      const invData = JSON.parse(inv.data_json || "{}");
      const isInterState = Boolean(body.isInterState ?? invData.isInterState);
      const id = `${noteType === "credit_note" ? "CN" : "DN"}-${crypto9.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let noteNumber = String(body.noteNumber || "").trim();
      runInTransaction(() => {
        if (!noteNumber) {
          noteNumber = getNextAvailableDocumentNumber(noteType).documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM adjustment_notes WHERE note_number = ?").get(noteNumber);
          if (dup) throw new HttpError(409, `Adjustment note number "${noteNumber}" already exists.`);
        }
        db.prepare(
          `INSERT INTO adjustment_notes (
            id, note_number, note_type, invoice_id, customer_id, customer_name,
            note_date, reason, subtotal, gst_amount, total_amount, is_inter_state,
            items_json, status, created_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Issued', ?, ?)`
        ).run(
          id,
          noteNumber,
          noteType,
          invoiceId,
          inv.customer_id || null,
          inv.customer_name,
          noteDate,
          reason,
          subtotal,
          gstAmount,
          totalAmount,
          isInterState ? 1 : 0,
          JSON.stringify(normalizedItems),
          user.username,
          now
        );
        bumpSequencePast(noteType, noteNumber);
        db.prepare(
          `INSERT INTO document_history (document_id, action, note, created_at)
           VALUES (?, ?, ?, ?)`
        ).run(
          invoiceId,
          noteType,
          `Issued ${noteType === "credit_note" ? "Credit Note" : "Debit Note"} ${noteNumber} for \u20B9${totalAmount}: ${reason}`,
          now
        );
      });
      logAudit(user, `${noteType}_created`, "adjustment_note", id, { noteNumber, invoiceId, totalAmount }, ip);
      const created = db.prepare(
        `SELECT a.*, d.document_number AS invoice_number
           FROM adjustment_notes a
           JOIN documents d ON d.id = a.invoice_id
           WHERE a.id = ?`
      ).get(id);
      sendJson(res, 201, mapAdjustmentNoteRow(created));
      return true;
    }
  }
  const adjCancelMatch = pathname.match(/^\/api\/adjustment-notes\/([^/]+)\/cancel$/);
  if (adjCancelMatch && method === "PATCH") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const id = decodeURIComponent(adjCancelMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM adjustment_notes WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "Adjustment note not found");
    db.prepare("UPDATE adjustment_notes SET status = 'Cancelled' WHERE id = ?").run(id);
    logAudit(user, "adjustment_note_cancelled", "adjustment_note", id, { noteNumber: existing.note_number }, ip);
    sendJson(res, 200, { ok: true, id, status: "Cancelled" });
    return true;
  }
  return false;
}

// server/routes/amcRoutes.ts
import crypto10 from "node:crypto";
var VALID_CONTRACT_STATUSES = /* @__PURE__ */ new Set(["Draft", "Active", "Pending Renewal", "Expired", "Cancelled"]);
var VALID_VISIT_STATUSES = /* @__PURE__ */ new Set(["Scheduled", "Completed", "Overdue", "Cancelled"]);
function computeAmcExpiryAlert(expiryDateStr, status) {
  const exp = parseFlexibleDate(expiryDateStr);
  if (!exp) return { daysRemaining: null, alertLevel: "ok" };
  const now = /* @__PURE__ */ new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / 864e5);
  if (status === "Cancelled") return { daysRemaining: diffDays, alertLevel: "ok" };
  if (diffDays < 0 || status === "Expired") return { daysRemaining: diffDays, alertLevel: "expired" };
  if (diffDays <= 15) return { daysRemaining: diffDays, alertLevel: "expiring_15" };
  if (diffDays <= 30) return { daysRemaining: diffDays, alertLevel: "expiring_30" };
  return { daysRemaining: diffDays, alertLevel: "ok" };
}
function mapVisitRow(v) {
  return {
    id: v.id,
    contractId: v.contract_id,
    visitNumber: v.visit_number,
    scheduledDate: v.scheduled_date,
    actualVisitDate: v.actual_visit_date || null,
    serviceEngineer: v.service_engineer || "",
    equipmentCondition: v.equipment_condition || "",
    workPerformed: v.work_performed || "",
    sparePartsUsed: v.spare_parts_used || "",
    observations: v.observations || "",
    customerAcknowledgement: v.customer_acknowledgement || "",
    nextServiceDate: v.next_service_date || null,
    status: v.status,
    createdAt: v.created_at,
    updatedAt: v.updated_at
  };
}
function mapContractRow(c) {
  const db = getDb();
  const visits = db.prepare("SELECT * FROM amc_visits WHERE contract_id = ? ORDER BY visit_number ASC").all(c.id).map(mapVisitRow);
  const alert = computeAmcExpiryAlert(c.expiry_date, c.status);
  return {
    id: c.id,
    amcNumber: c.amc_number,
    documentId: c.document_id || null,
    customerId: c.customer_id || null,
    customerName: c.customer_name,
    equipmentDetails: c.equipment_details,
    equipmentLocation: c.equipment_location,
    capacityLabel: c.capacity_label,
    serialNumbers: c.serial_numbers,
    installationDate: c.installation_date || null,
    startDate: c.start_date,
    expiryDate: c.expiry_date,
    contractValue: round2(Number(c.contract_value) || 0),
    gstAmount: round2(Number(c.gst_amount) || 0),
    totalValue: round2(Number(c.total_value) || 0),
    paymentTerms: c.payment_terms || "",
    status: c.status,
    renewedFromId: c.renewed_from_id || null,
    notes: c.notes || "",
    daysRemaining: alert.daysRemaining,
    alertLevel: alert.alertLevel,
    visitStats: {
      total: visits.length,
      completed: visits.filter((v) => v.status === "Completed").length,
      overdue: visits.filter((v) => v.status === "Overdue").length,
      scheduled: visits.filter((v) => v.status === "Scheduled").length
    },
    visits,
    createdBy: c.created_by || null,
    createdAt: c.created_at,
    updatedAt: c.updated_at
  };
}
function generateDefaultVisits(contractId, startDateStr, visitCount = 4) {
  const db = getDb();
  const start = parseFlexibleDate(startDateStr) || /* @__PURE__ */ new Date();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const stepMonths = Math.max(1, Math.floor(12 / Math.max(1, visitCount)));
  const stmt = db.prepare(
    `INSERT INTO amc_visits (
      id, contract_id, visit_number, scheduled_date, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'Scheduled', ?, ?)`
  );
  for (let i = 1; i <= visitCount; i++) {
    const dt = new Date(start);
    dt.setMonth(dt.getMonth() + (i - 1) * stepMonths + 1);
    const id = `VST-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
    stmt.run(id, contractId, i, toIsoDate(dt), now, now);
  }
}
async function handleAmcRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/amc-contracts") {
    if (method === "GET") {
      requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const status = url.searchParams.get("status") || "all";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare("SELECT * FROM amc_contracts ORDER BY expiry_date ASC").all();
      let list = rows.map(mapContractRow);
      if (status !== "all") list = list.filter((c) => c.status === status);
      if (customerId) list = list.filter((c) => c.customerId === customerId);
      if (search) {
        list = list.filter(
          (c) => c.amcNumber.toLowerCase().includes(search) || c.customerName.toLowerCase().includes(search) || c.equipmentDetails.toLowerCase().includes(search) || c.serialNumbers.toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const customerName = String(body.customerName || "").trim();
      const startDate = String(body.startDate || "").trim();
      const expiryDate = String(body.expiryDate || "").trim();
      if (!customerName || !startDate || !expiryDate) {
        throw new HttpError(400, "customerName, startDate, and expiryDate are required");
      }
      const db = getDb();
      const id = `AMC-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let amcNumber = String(body.amcNumber || "").trim();
      const status = String(body.status || "Active");
      if (!VALID_CONTRACT_STATUSES.has(status)) {
        throw new HttpError(400, "Invalid AMC contract status");
      }
      const contractValue = round2(Number(body.contractValue) || 0);
      const gstAmount = round2(Number(body.gstAmount) || 0);
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, "AMC contract value and GST amount cannot be negative.");
      }
      const totalValue = body.totalValue !== void 0 && body.totalValue !== null && String(body.totalValue) !== "" ? round2(Number(body.totalValue)) : round2(contractValue + gstAmount);
      const visitsCount = Math.min(12, Math.max(1, Number(body.visitsCount) || 4));
      runInTransaction(() => {
        if (!amcNumber) {
          amcNumber = getNextAvailableDocumentNumber("amc").documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM amc_contracts WHERE amc_number = ?").get(amcNumber);
          if (dup) throw new HttpError(409, `AMC contract number "${amcNumber}" already exists.`);
        }
        db.prepare(
          `INSERT INTO amc_contracts (
            id, amc_number, document_id, customer_id, customer_name,
            equipment_details, equipment_location, capacity_label, serial_numbers,
            installation_date, start_date, expiry_date, contract_value, gst_amount,
            total_value, payment_terms, status, renewed_from_id, notes, created_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          amcNumber,
          body.documentId || null,
          body.customerId || null,
          customerName,
          String(body.equipmentDetails || "").trim(),
          String(body.equipmentLocation || "").trim(),
          String(body.capacityLabel || "").trim(),
          String(body.serialNumbers || "").trim(),
          body.installationDate ? String(body.installationDate).trim() : null,
          startDate,
          expiryDate,
          contractValue,
          gstAmount,
          totalValue,
          String(body.paymentTerms || "").trim(),
          status,
          body.renewedFromId || null,
          String(body.notes || "").trim(),
          user.username,
          now,
          now
        );
        if (Array.isArray(body.customVisits) && body.customVisits.length > 0) {
          const vStmt = db.prepare(
            `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, 'Scheduled', ?, ?)`
          );
          body.customVisits.forEach((v, idx) => {
            vStmt.run(
              `VST-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`,
              id,
              idx + 1,
              String(v.scheduledDate || startDate),
              now,
              now
            );
          });
        } else {
          generateDefaultVisits(id, startDate, visitsCount);
        }
        bumpSequencePast("amc", amcNumber);
      });
      logAudit(user, "amc_contract_created", "amc_contract", id, { amcNumber, customerName }, ip);
      const created = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      sendJson(res, 201, mapContractRow(created));
      return true;
    }
  }
  const renewMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)\/renew$/);
  if (renewMatch && method === "POST") {
    const user = requireRole(ctx, ["Administrator", "Manager"]);
    const id = decodeURIComponent(renewMatch[1]);
    const db = getDb();
    const oldContract = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
    if (!oldContract) throw new HttpError(404, "AMC contract not found");
    const body = await readJsonBody(req);
    const oldExp = parseFlexibleDate(oldContract.expiry_date) || /* @__PURE__ */ new Date();
    const newStart = new Date(oldExp.getTime() + 864e5);
    const newEnd = new Date(newStart);
    newEnd.setFullYear(newEnd.getFullYear() + 1);
    newEnd.setDate(newEnd.getDate() - 1);
    const startDate = String(body.startDate || toIsoDate(newStart));
    const expiryDate = String(body.expiryDate || toIsoDate(newEnd));
    const newId = `AMC-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let newNumber = String(body.amcNumber || "").trim();
    runInTransaction(() => {
      if (!newNumber) {
        newNumber = getNextAvailableDocumentNumber("amc").documentNumber;
      } else {
        const dup = db.prepare("SELECT id FROM amc_contracts WHERE amc_number = ?").get(newNumber);
        if (dup) throw new HttpError(409, `AMC contract number "${newNumber}" already exists.`);
      }
      const contractValue = round2(Number(body.contractValue ?? oldContract.contract_value));
      const gstAmount = round2(Number(body.gstAmount ?? oldContract.gst_amount));
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, "AMC contract value and GST cannot be negative.");
      }
      const totalValue = body.totalValue !== void 0 && body.totalValue !== null && String(body.totalValue) !== "" ? round2(Number(body.totalValue)) : round2(contractValue + gstAmount);
      db.prepare(
        `INSERT INTO amc_contracts (
          id, amc_number, document_id, customer_id, customer_name,
          equipment_details, equipment_location, capacity_label, serial_numbers,
          installation_date, start_date, expiry_date, contract_value, gst_amount,
          total_value, payment_terms, status, renewed_from_id, notes, created_by,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, ?)`
      ).run(
        newId,
        newNumber,
        oldContract.document_id,
        oldContract.customer_id,
        oldContract.customer_name,
        oldContract.equipment_details,
        oldContract.equipment_location,
        oldContract.capacity_label,
        oldContract.serial_numbers,
        oldContract.installation_date,
        startDate,
        expiryDate,
        contractValue,
        gstAmount,
        totalValue,
        oldContract.payment_terms,
        id,
        `Renewed from ${oldContract.amc_number}`,
        user.username,
        now,
        now
      );
      generateDefaultVisits(newId, startDate, 4);
      bumpSequencePast("amc", newNumber);
    });
    logAudit(user, "amc_contract_renewed", "amc_contract", newId, { renewedFrom: oldContract.amc_number }, ip);
    const created = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(newId);
    sendJson(res, 201, mapContractRow(created));
    return true;
  }
  const addVisitMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)\/visits$/);
  if (addVisitMatch && method === "POST") {
    const user = requireAuth(ctx);
    const contractId = decodeURIComponent(addVisitMatch[1]);
    const db = getDb();
    const contract = db.prepare("SELECT id FROM amc_contracts WHERE id = ?").get(contractId);
    if (!contract) throw new HttpError(404, "AMC contract not found");
    const body = await readJsonBody(req);
    const maxRow = db.prepare("SELECT COALESCE(MAX(visit_number), 0) AS max_num FROM amc_visits WHERE contract_id = ?").get(contractId);
    const visitNumber = maxRow.max_num + 1;
    const id = `VST-${crypto10.randomUUID().slice(0, 8).toUpperCase()}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `INSERT INTO amc_visits (id, contract_id, visit_number, scheduled_date, service_engineer, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Scheduled', ?, ?)`
    ).run(
      id,
      contractId,
      visitNumber,
      String(body.scheduledDate || toIsoDate(/* @__PURE__ */ new Date())),
      String(body.serviceEngineer || "").trim(),
      now,
      now
    );
    logAudit(user, "amc_visit_added", "amc_visit", id, { contractId, visitNumber }, ip);
    const created = db.prepare("SELECT * FROM amc_visits WHERE id = ?").get(id);
    sendJson(res, 201, mapVisitRow(created));
    return true;
  }
  const contractMatch = pathname.match(/^\/api\/amc-contracts\/([^/]+)$/);
  if (contractMatch) {
    const id = decodeURIComponent(contractMatch[1]);
    const db = getDb();
    if (method === "GET") {
      requireAuth(ctx);
      const row = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      if (!row) throw new HttpError(404, "AMC contract not found");
      sendJson(res, 200, mapContractRow(row));
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "AMC contract not found");
      const body = await readJsonBody(req);
      const status = String(body.status ?? existing.status);
      if (!VALID_CONTRACT_STATUSES.has(status)) {
        throw new HttpError(400, "Invalid AMC contract status");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const contractValue = round2(Number(body.contractValue ?? existing.contract_value));
      const gstAmount = round2(Number(body.gstAmount ?? existing.gst_amount));
      if (contractValue < 0 || gstAmount < 0) {
        throw new HttpError(400, "AMC contract value and GST cannot be negative.");
      }
      const totalValue = body.totalValue !== void 0 && body.totalValue !== null && String(body.totalValue) !== "" ? round2(Number(body.totalValue)) : round2(contractValue + gstAmount);
      db.prepare(
        `UPDATE amc_contracts SET
          customer_name = ?, equipment_details = ?, equipment_location = ?,
          capacity_label = ?, serial_numbers = ?, installation_date = ?,
          start_date = ?, expiry_date = ?, contract_value = ?, gst_amount = ?,
          total_value = ?, payment_terms = ?, status = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(body.customerName ?? existing.customer_name).trim(),
        String(body.equipmentDetails ?? existing.equipment_details).trim(),
        String(body.equipmentLocation ?? existing.equipment_location).trim(),
        String(body.capacityLabel ?? existing.capacity_label).trim(),
        String(body.serialNumbers ?? existing.serial_numbers).trim(),
        body.installationDate !== void 0 ? body.installationDate : existing.installation_date,
        String(body.startDate ?? existing.start_date).trim(),
        String(body.expiryDate ?? existing.expiry_date).trim(),
        contractValue,
        gstAmount,
        totalValue,
        String(body.paymentTerms ?? existing.payment_terms).trim(),
        status,
        String(body.notes ?? existing.notes).trim(),
        now,
        id
      );
      logAudit(user, "amc_contract_updated", "amc_contract", id, { amcNumber: existing.amc_number }, ip);
      const updated = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      sendJson(res, 200, mapContractRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM amc_contracts WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "AMC contract not found");
      db.prepare("DELETE FROM amc_contracts WHERE id = ?").run(id);
      logAudit(admin, "amc_contract_deleted", "amc_contract", id, { amcNumber: existing.amc_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  const visitMatch = pathname.match(/^\/api\/amc-visits\/([^/]+)$/);
  if (visitMatch && method === "PUT") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(visitMatch[1]);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM amc_visits WHERE id = ?").get(id);
    if (!existing) throw new HttpError(404, "AMC visit not found");
    const body = await readJsonBody(req);
    const status = String(body.status ?? existing.status);
    if (!VALID_VISIT_STATUSES.has(status)) {
      throw new HttpError(400, "Invalid AMC visit status");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.prepare(
      `UPDATE amc_visits SET
        scheduled_date = ?, actual_visit_date = ?, service_engineer = ?,
        equipment_condition = ?, work_performed = ?, spare_parts_used = ?,
        observations = ?, customer_acknowledgement = ?, next_service_date = ?,
        status = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      String(body.scheduledDate ?? existing.scheduled_date),
      body.actualVisitDate !== void 0 ? body.actualVisitDate : existing.actual_visit_date,
      String(body.serviceEngineer ?? existing.service_engineer).trim(),
      String(body.equipmentCondition ?? existing.equipment_condition).trim(),
      String(body.workPerformed ?? existing.work_performed).trim(),
      String(body.sparePartsUsed ?? existing.spare_parts_used).trim(),
      String(body.observations ?? existing.observations).trim(),
      String(body.customerAcknowledgement ?? existing.customer_acknowledgement).trim(),
      body.nextServiceDate !== void 0 ? body.nextServiceDate : existing.next_service_date,
      status,
      now,
      id
    );
    logAudit(user, "amc_visit_updated", "amc_visit", id, { status: body.status ?? existing.status }, ip);
    const updated = db.prepare("SELECT * FROM amc_visits WHERE id = ?").get(id);
    sendJson(res, 200, mapVisitRow(updated));
    return true;
  }
  return false;
}

// server/routes/serviceRoutes.ts
import crypto11 from "node:crypto";
var VALID_PRIORITIES = /* @__PURE__ */ new Set(["Low", "Medium", "High", "Critical"]);
var VALID_TICKET_STATUSES = /* @__PURE__ */ new Set([
  "New",
  "Assigned",
  "In Progress",
  "Waiting for Parts",
  "Resolved",
  "Closed"
]);
function mapTicketRow(row) {
  return {
    id: row.id,
    ticketNumber: row.ticket_number,
    customerId: row.customer_id || null,
    customerName: row.customer_name,
    equipment: row.equipment || "",
    siteAddress: row.site_address || "",
    complaintDate: row.complaint_date,
    complaintDescription: row.complaint_description,
    priority: row.priority,
    assignedEngineer: row.assigned_engineer || "",
    targetResolutionDate: row.target_resolution_date || null,
    status: row.status,
    diagnosis: row.diagnosis || "",
    workPerformed: row.work_performed || "",
    materialsUsed: row.materials_used || "",
    recommendations: row.recommendations || "",
    technicianSignature: row.technician_signature || "",
    customerAcknowledgement: row.customer_acknowledgement || "",
    resolvedAt: row.resolved_at || null,
    createdBy: row.created_by || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
async function handleServiceRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/service-tickets") {
    if (method === "GET") {
      requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const status = url.searchParams.get("status") || "all";
      const priority = url.searchParams.get("priority") || "all";
      const customerId = url.searchParams.get("customerId") || "";
      const db = getDb();
      const rows = db.prepare("SELECT * FROM service_tickets ORDER BY created_at DESC").all();
      let list = rows.map(mapTicketRow);
      if (status !== "all") list = list.filter((t) => t.status === status);
      if (priority !== "all") list = list.filter((t) => t.priority === priority);
      if (customerId) list = list.filter((t) => t.customerId === customerId);
      if (search) {
        list = list.filter(
          (t) => t.ticketNumber.toLowerCase().includes(search) || t.customerName.toLowerCase().includes(search) || t.equipment.toLowerCase().includes(search) || t.assignedEngineer.toLowerCase().includes(search) || t.complaintDescription.toLowerCase().includes(search)
        );
      }
      sendJson(res, 200, list);
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const customerName = String(body.customerName || "").trim();
      const complaintDate = String(body.complaintDate || "").trim();
      const complaintDescription = String(body.complaintDescription || "").trim();
      const priority = String(body.priority || "Medium");
      const assignedEngineer = String(body.assignedEngineer || "").trim();
      const initialStatus = String(body.status || (assignedEngineer ? "Assigned" : "New"));
      if (!customerName || !complaintDate || !complaintDescription) {
        throw new HttpError(400, "customerName, complaintDate, and complaintDescription are required.");
      }
      if (!VALID_PRIORITIES.has(priority)) throw new HttpError(400, "Invalid priority");
      if (!VALID_TICKET_STATUSES.has(initialStatus)) throw new HttpError(400, "Invalid status");
      const db = getDb();
      const id = `TKT-${crypto11.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let ticketNumber = String(body.ticketNumber || "").trim();
      runInTransaction(() => {
        if (!ticketNumber) {
          ticketNumber = getNextAvailableDocumentNumber("service_ticket").documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM service_tickets WHERE ticket_number = ?").get(ticketNumber);
          if (dup) throw new HttpError(409, `Service ticket "${ticketNumber}" already exists.`);
        }
        db.prepare(
          `INSERT INTO service_tickets (
            id, ticket_number, customer_id, customer_name, equipment, site_address,
            complaint_date, complaint_description, priority, assigned_engineer,
            target_resolution_date, status, diagnosis, work_performed, materials_used,
            recommendations, technician_signature, customer_acknowledgement,
            created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          ticketNumber,
          body.customerId || null,
          customerName,
          String(body.equipment || "").trim(),
          String(body.siteAddress || "").trim(),
          complaintDate,
          complaintDescription,
          priority,
          assignedEngineer,
          body.targetResolutionDate ? String(body.targetResolutionDate).trim() : null,
          initialStatus,
          String(body.diagnosis || "").trim(),
          String(body.workPerformed || "").trim(),
          String(body.materialsUsed || "").trim(),
          String(body.recommendations || "").trim(),
          String(body.technicianSignature || "").trim(),
          String(body.customerAcknowledgement || "").trim(),
          user.username,
          now,
          now
        );
        bumpSequencePast("service_ticket", ticketNumber);
      });
      logAudit(user, "service_ticket_created", "service_ticket", id, { ticketNumber, priority }, ip);
      const created = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      sendJson(res, 201, mapTicketRow(created));
      return true;
    }
  }
  const ticketMatch = pathname.match(/^\/api\/service-tickets\/([^/]+)$/);
  if (ticketMatch) {
    const id = decodeURIComponent(ticketMatch[1]);
    const db = getDb();
    if (method === "GET") {
      requireAuth(ctx);
      const row = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      if (!row) throw new HttpError(404, "Service ticket not found");
      sendJson(res, 200, mapTicketRow(row));
      return true;
    }
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Service ticket not found");
      const body = await readJsonBody(req);
      const status = String(body.status ?? existing.status);
      const priority = String(body.priority ?? existing.priority);
      if (!VALID_TICKET_STATUSES.has(status)) throw new HttpError(400, "Invalid ticket status");
      if (!VALID_PRIORITIES.has(priority)) throw new HttpError(400, "Invalid priority");
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const resolvedAt = (status === "Resolved" || status === "Closed") && !existing.resolved_at ? now : status !== "Resolved" && status !== "Closed" ? null : existing.resolved_at;
      db.prepare(
        `UPDATE service_tickets SET
          customer_id = ?, customer_name = ?, equipment = ?, site_address = ?,
          complaint_date = ?, complaint_description = ?, priority = ?, assigned_engineer = ?,
          target_resolution_date = ?, status = ?, diagnosis = ?, work_performed = ?,
          materials_used = ?, recommendations = ?, technician_signature = ?,
          customer_acknowledgement = ?, resolved_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        body.customerId !== void 0 ? body.customerId || null : existing.customer_id,
        String(body.customerName ?? existing.customer_name).trim(),
        String(body.equipment ?? existing.equipment).trim(),
        String(body.siteAddress ?? existing.site_address).trim(),
        String(body.complaintDate ?? existing.complaint_date).trim(),
        String(body.complaintDescription ?? existing.complaint_description).trim(),
        priority,
        String(body.assignedEngineer ?? existing.assigned_engineer).trim(),
        body.targetResolutionDate !== void 0 ? body.targetResolutionDate : existing.target_resolution_date,
        status,
        String(body.diagnosis ?? existing.diagnosis).trim(),
        String(body.workPerformed ?? existing.work_performed).trim(),
        String(body.materialsUsed ?? existing.materials_used).trim(),
        String(body.recommendations ?? existing.recommendations).trim(),
        String(body.technicianSignature ?? existing.technician_signature).trim(),
        String(body.customerAcknowledgement ?? existing.customer_acknowledgement).trim(),
        resolvedAt,
        now,
        id
      );
      logAudit(user, "service_ticket_updated", "service_ticket", id, { ticketNumber: existing.ticket_number, status }, ip);
      const updated = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      sendJson(res, 200, mapTicketRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM service_tickets WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Service ticket not found");
      db.prepare("DELETE FROM service_tickets WHERE id = ?").run(id);
      logAudit(admin, "service_ticket_deleted", "service_ticket", id, { ticketNumber: existing.ticket_number }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  return false;
}

// server/routes/inventoryRoutes.ts
import crypto12 from "node:crypto";
var VALID_MOVEMENT_TYPES = /* @__PURE__ */ new Set([
  "Stock In",
  "Stock Out",
  "Adjustment",
  "Purchase",
  "Service Consumption"
]);
function mapItemRow(r) {
  const currentStock = Number(r.current_stock) || 0;
  const minimumStock = Number(r.minimum_stock) || 0;
  const purchasePrice = round2(Number(r.purchase_price) || 0);
  const sellingPrice = round2(Number(r.selling_price) || 0);
  return {
    id: r.id,
    itemCode: r.item_code,
    itemName: r.item_name,
    category: r.category,
    manufacturer: r.manufacturer || "",
    model: r.model || "",
    unit: r.unit || "Nos",
    purchasePrice,
    sellingPrice,
    gstRate: Number(r.gst_rate) || 18,
    hsnCode: r.hsn_code || "84159000",
    currentStock,
    minimumStock,
    location: r.location || "Main Warehouse",
    isLowStock: currentStock <= minimumStock,
    stockValuePurchase: round2(currentStock * purchasePrice),
    stockValueSelling: round2(currentStock * sellingPrice),
    isActive: Boolean(r.is_active),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}
function mapMovementRow(m) {
  return {
    id: m.id,
    itemId: m.item_id,
    itemCode: m.item_code || "",
    itemName: m.item_name || "",
    movementType: m.movement_type,
    quantity: Number(m.quantity) || 0,
    previousStock: Number(m.previous_stock) || 0,
    newStock: Number(m.new_stock) || 0,
    unitCost: round2(Number(m.unit_cost) || 0),
    referenceType: m.reference_type || null,
    referenceId: m.reference_id || null,
    notes: m.notes || "",
    createdBy: m.created_by || null,
    createdAt: m.created_at
  };
}
async function handleInventoryRoutes(ctx) {
  const { url, method, req, res, ip } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/inventory/movements" && method === "GET") {
    requireAuth(ctx);
    const db = getDb();
    const rows = db.prepare(
      `SELECT m.*, i.item_code, i.item_name
         FROM stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         ORDER BY m.created_at DESC LIMIT 200`
    ).all();
    sendJson(res, 200, rows.map(mapMovementRow));
    return true;
  }
  if (pathname === "/api/inventory") {
    if (method === "GET") {
      requireAuth(ctx);
      const search = (url.searchParams.get("search") || "").trim().toLowerCase();
      const category = url.searchParams.get("category") || "all";
      const lowOnly = url.searchParams.get("lowStock") === "true";
      const db = getDb();
      const rows = db.prepare("SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY lower(item_name) ASC").all();
      const allItems = rows.map(mapItemRow);
      let items = allItems;
      if (category !== "all") items = items.filter((i) => i.category === category);
      if (lowOnly) items = items.filter((i) => i.isLowStock);
      if (search) {
        items = items.filter(
          (i) => i.itemCode.toLowerCase().includes(search) || i.itemName.toLowerCase().includes(search) || i.manufacturer.toLowerCase().includes(search) || i.model.toLowerCase().includes(search) || i.hsnCode.toLowerCase().includes(search)
        );
      }
      const valuation = {
        totalItems: allItems.length,
        lowStockCount: allItems.filter((i) => i.isLowStock).length,
        totalPurchaseValue: round2(allItems.reduce((s, i) => s + i.stockValuePurchase, 0)),
        totalSellingValue: round2(allItems.reduce((s, i) => s + i.stockValueSelling, 0))
      };
      sendJson(res, 200, { items, valuation });
      return true;
    }
    if (method === "POST") {
      const user = requireAuth(ctx);
      const body = await readJsonBody(req);
      const itemName = String(body.itemName || "").trim();
      if (!itemName) throw new HttpError(400, "Item name is required.");
      const db = getDb();
      const id = `INV-${crypto12.randomUUID().slice(0, 8).toUpperCase()}`;
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let itemCode = String(body.itemCode || "").trim().toUpperCase();
      const rawInitStock = Number(body.currentStock ?? 0);
      const rawMinStock = Number(body.minimumStock ?? 0);
      const purchasePrice = round2(Number(body.purchasePrice) || 0);
      const sellingPrice = round2(Number(body.sellingPrice) || 0);
      if (!Number.isFinite(rawInitStock) || rawInitStock < 0) {
        throw new HttpError(400, "Opening stock cannot be negative.");
      }
      if (!Number.isFinite(rawMinStock) || rawMinStock < 0) {
        throw new HttpError(400, "Minimum alert stock cannot be negative.");
      }
      if (purchasePrice < 0 || sellingPrice < 0) {
        throw new HttpError(400, "Purchase and selling prices cannot be negative.");
      }
      const initialStock = round2(rawInitStock);
      const rawGst = body.gstRate;
      const gstRate = rawGst !== void 0 && rawGst !== null && String(rawGst) !== "" && Number(rawGst) >= 0 ? Number(rawGst) : 18;
      runInTransaction(() => {
        if (!itemCode) {
          itemCode = getNextAvailableDocumentNumber("inventory_item").documentNumber;
        } else {
          const dup = db.prepare("SELECT id FROM inventory_items WHERE item_code = ?").get(itemCode);
          if (dup) throw new HttpError(409, `Item code "${itemCode}" already exists.`);
        }
        db.prepare(
          `INSERT INTO inventory_items (
            id, item_code, item_name, category, manufacturer, model, unit,
            purchase_price, selling_price, gst_rate, hsn_code, current_stock,
            minimum_stock, location, is_active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          id,
          itemCode,
          itemName,
          String(body.category || "Spare Parts").trim(),
          String(body.manufacturer || "").trim(),
          String(body.model || "").trim(),
          String(body.unit || "Nos").trim(),
          purchasePrice,
          sellingPrice,
          gstRate,
          String(body.hsnCode || "84159000").trim(),
          initialStock,
          round2(rawMinStock),
          String(body.location || "Main Warehouse").trim(),
          now,
          now
        );
        if (initialStock > 0) {
          db.prepare(
            `INSERT INTO stock_movements (
              id, item_id, movement_type, quantity, previous_stock, new_stock,
              unit_cost, notes, created_by, created_at
            ) VALUES (?, ?, 'Stock In', ?, 0, ?, ?, 'Opening stock entry', ?, ?)`
          ).run(
            `MOV-${crypto12.randomUUID().slice(0, 8).toUpperCase()}`,
            id,
            initialStock,
            initialStock,
            purchasePrice,
            user.username,
            now
          );
        }
        bumpSequencePast("inventory_item", itemCode);
      });
      logAudit(user, "inventory_item_created", "inventory_item", id, { itemCode, itemName }, ip);
      const created = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      sendJson(res, 201, mapItemRow(created));
      return true;
    }
  }
  const moveMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/movement$/);
  if (moveMatch && method === "POST") {
    const user = requireAuth(ctx);
    const id = decodeURIComponent(moveMatch[1]);
    const body = await readJsonBody(req);
    const movementType = String(body.movementType || "");
    const qty = Number(body.quantity);
    if (!VALID_MOVEMENT_TYPES.has(movementType)) {
      throw new HttpError(400, "Invalid movement type");
    }
    if (movementType !== "Adjustment" && (!Number.isFinite(qty) || qty <= 0)) {
      throw new HttpError(400, "Quantity must be positive");
    }
    if (movementType === "Adjustment" && body.newAbsoluteStock === void 0 && !Number.isFinite(qty)) {
      throw new HttpError(400, "Valid adjustment quantity or newAbsoluteStock is required");
    }
    const db = getDb();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const movId = `MOV-${crypto12.randomUUID().slice(0, 8).toUpperCase()}`;
    let itemCode = "";
    let prevStock = 0;
    let newStock = 0;
    runInTransaction(() => {
      const item = db.prepare("SELECT * FROM inventory_items WHERE id = ? AND is_active = 1").get(id);
      if (!item) throw new HttpError(404, "Inventory item not found");
      itemCode = item.item_code;
      prevStock = Number(item.current_stock) || 0;
      let loggedQty = qty;
      if (movementType === "Stock In" || movementType === "Purchase") {
        newStock = round2(prevStock + qty);
      } else if (movementType === "Stock Out" || movementType === "Service Consumption") {
        if (qty > prevStock) {
          throw new HttpError(400, `Insufficient stock (${prevStock} ${item.unit} available). Stock cannot become negative.`);
        }
        newStock = round2(prevStock - qty);
      } else if (movementType === "Adjustment") {
        if (body.newAbsoluteStock !== void 0) {
          const target = round2(Number(body.newAbsoluteStock));
          if (!Number.isFinite(target) || target < 0) {
            throw new HttpError(400, "Adjusted stock level cannot be negative.");
          }
          newStock = target;
          loggedQty = round2(newStock - prevStock);
        } else {
          const candidate = round2(prevStock + qty);
          if (candidate < 0) {
            throw new HttpError(400, `Adjustment would reduce stock below zero (${candidate}). Stock cannot become negative.`);
          }
          newStock = candidate;
        }
      }
      db.prepare("UPDATE inventory_items SET current_stock = ?, updated_at = ? WHERE id = ?").run(
        newStock,
        now,
        id
      );
      db.prepare(
        `INSERT INTO stock_movements (
          id, item_id, movement_type, quantity, previous_stock, new_stock,
          unit_cost, reference_type, reference_id, notes, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        movId,
        id,
        movementType,
        loggedQty,
        prevStock,
        newStock,
        Math.max(0, round2(Number(body.unitCost) || Number(item.purchase_price) || 0)),
        body.referenceType ? String(body.referenceType) : null,
        body.referenceId ? String(body.referenceId) : null,
        String(body.notes || "").trim(),
        user.username,
        now
      );
    });
    logAudit(
      user,
      "inventory_stock_movement",
      "inventory_item",
      id,
      { itemCode, movementType, prevStock, newStock },
      ip
    );
    const updated = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
    sendJson(res, 200, mapItemRow(updated));
    return true;
  }
  const itemMovementsMatch = pathname.match(/^\/api\/inventory\/([^/]+)\/movements$/);
  if (itemMovementsMatch && method === "GET") {
    requireAuth(ctx);
    const id = decodeURIComponent(itemMovementsMatch[1]);
    const db = getDb();
    const rows = db.prepare(
      `SELECT m.*, i.item_code, i.item_name
         FROM stock_movements m
         JOIN inventory_items i ON i.id = m.item_id
         WHERE m.item_id = ?
         ORDER BY m.created_at DESC`
    ).all(id);
    sendJson(res, 200, rows.map(mapMovementRow));
    return true;
  }
  const itemMatch = pathname.match(/^\/api\/inventory\/([^/]+)$/);
  if (itemMatch) {
    const id = decodeURIComponent(itemMatch[1]);
    const db = getDb();
    if (method === "PUT") {
      const user = requireAuth(ctx);
      const existing = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Inventory item not found");
      const body = await readJsonBody(req);
      const purchasePrice = round2(Number(body.purchasePrice ?? existing.purchase_price));
      const sellingPrice = round2(Number(body.sellingPrice ?? existing.selling_price));
      const gstRate = Number(body.gstRate ?? existing.gst_rate);
      const minimumStock = round2(Number(body.minimumStock ?? existing.minimum_stock));
      if (purchasePrice < 0 || sellingPrice < 0 || !Number.isFinite(gstRate) || gstRate < 0 || minimumStock < 0) {
        throw new HttpError(400, "Prices, GST rate, and minimum stock cannot be negative.");
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      db.prepare(
        `UPDATE inventory_items SET
          item_name = ?, category = ?, manufacturer = ?, model = ?, unit = ?,
          purchase_price = ?, selling_price = ?, gst_rate = ?, hsn_code = ?,
          minimum_stock = ?, location = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        String(body.itemName ?? existing.item_name).trim(),
        String(body.category ?? existing.category).trim(),
        String(body.manufacturer ?? existing.manufacturer).trim(),
        String(body.model ?? existing.model).trim(),
        String(body.unit ?? existing.unit).trim(),
        purchasePrice,
        sellingPrice,
        gstRate,
        String(body.hsnCode ?? existing.hsn_code).trim(),
        minimumStock,
        String(body.location ?? existing.location).trim(),
        now,
        id
      );
      logAudit(user, "inventory_item_updated", "inventory_item", id, { itemCode: existing.item_code }, ip);
      const updated = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      sendJson(res, 200, mapItemRow(updated));
      return true;
    }
    if (method === "DELETE") {
      const admin = requireRole(ctx, ["Administrator"]);
      const existing = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
      if (!existing) throw new HttpError(404, "Inventory item not found");
      db.prepare("DELETE FROM inventory_items WHERE id = ?").run(id);
      logAudit(admin, "inventory_item_deleted", "inventory_item", id, { itemCode: existing.item_code }, ip);
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }
  return false;
}

// server/routes/reportsRoutes.ts
function isWithinFilters(dateStr, createdAt, dateFrom, dateTo, fy) {
  const dt = parseFlexibleDate(dateStr) || new Date(createdAt);
  if (isNaN(dt.getTime())) return true;
  if (dateFrom) {
    const fromDt = parseFlexibleDate(dateFrom);
    if (fromDt && dt < fromDt) return false;
  }
  if (dateTo) {
    const toDt = parseFlexibleDate(dateTo);
    if (toDt) {
      toDt.setHours(23, 59, 59, 999);
      if (dt > toDt) return false;
    }
  }
  if (fy && fy !== "all") {
    const parts = fy.split("-");
    if (parts.length === 2) {
      const startYr = 2e3 + Number(parts[0]);
      const endYr = 2e3 + Number(parts[1]);
      const fyStart = new Date(startYr, 3, 1);
      const fyEnd = new Date(endYr, 2, 31, 23, 59, 59, 999);
      if (dt < fyStart || dt > fyEnd) return false;
    }
  }
  return true;
}
async function handleReportsRoutes(ctx) {
  const { url, method, res } = ctx;
  const pathname = url.pathname;
  if (pathname === "/api/notifications" && method === "GET") {
    requireAuth(ctx);
    syncSystemNotifications();
    const db = getDb();
    const rows = db.prepare("SELECT * FROM notifications ORDER BY is_read ASC, created_at DESC LIMIT 80").all();
    const notifications = rows.map((r) => ({
      id: r.id,
      category: r.category,
      severity: r.severity,
      title: r.title,
      message: r.message,
      entityType: r.entity_type,
      entityId: r.entity_id,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at
    }));
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    sendJson(res, 200, { notifications, unreadCount });
    return true;
  }
  const readMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
  if (readMatch && method === "PATCH") {
    requireAuth(ctx);
    const id = decodeURIComponent(readMatch[1]);
    const db = getDb();
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ?").run(id);
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/notifications/mark-all-read" && method === "POST") {
    requireAuth(ctx);
    const db = getDb();
    db.prepare("UPDATE notifications SET is_read = 1 WHERE is_read = 0").run();
    sendJson(res, 200, { ok: true });
    return true;
  }
  if (pathname === "/api/dashboard" && method === "GET") {
    requireAuth(ctx);
    syncSystemNotifications();
    const db = getDb();
    const allDocs = db.prepare("SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC").all().map(mapDocumentRow);
    const totalCustomersRow = db.prepare("SELECT COUNT(*) as cnt FROM customers WHERE deleted_at IS NULL").get();
    const quotations = allDocs.filter((d) => d.documentType === "quotation");
    const invoices = allDocs.filter((d) => d.documentType === "invoice");
    const totalQuotations = quotations.length;
    const approvedQuotations = quotations.filter(
      (q) => q.status === "Approved" || q.status === "Completed" || Boolean(q.convertedToId)
    ).length;
    const pendingQuotations = quotations.filter(
      (q) => q.status === "Draft" || q.status === "Sent"
    ).length;
    const convertedQuotations = quotations.filter((q) => Boolean(q.convertedToId)).length;
    const quotationConversionRate = totalQuotations > 0 ? round2(convertedQuotations / totalQuotations * 100) : 0;
    const activeInvoices = invoices.filter(
      (inv) => inv.status !== "Cancelled" && inv.status !== "Rejected"
    );
    const totalInvoices = invoices.length;
    const totalRevenueInvoiced = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount), 0)
    );
    const paymentsReceived = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.amountReceived ?? 0), 0)
    );
    const outstandingInvoiceAmount = round2(
      activeInvoices.reduce((s, inv) => s + (inv.paymentSummary?.outstandingBalance ?? inv.totalAmount), 0)
    );
    const overdueInvoices = activeInvoices.filter(
      (inv) => inv.paymentSummary?.paymentStatus === "Overdue"
    ).length;
    const amcContracts = db.prepare("SELECT * FROM amc_contracts").all();
    const now = /* @__PURE__ */ new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const in30Days = new Date(today.getTime() + 30 * 864e5);
    let activeAmcs = 0;
    let expiringAmcs = 0;
    for (const c of amcContracts) {
      if (c.status === "Cancelled" || c.status === "Draft") continue;
      const exp = parseFlexibleDate(c.expiry_date);
      if (c.status === "Active" || c.status === "Pending Renewal") {
        activeAmcs++;
      }
      if (exp && exp >= today && exp <= in30Days) {
        expiringAmcs++;
      }
    }
    const openTicketsRow = db.prepare(
      "SELECT COUNT(*) as cnt FROM service_tickets WHERE status IN ('New', 'Assigned', 'In Progress', 'Waiting for Parts')"
    ).get();
    const lowStockRow = db.prepare("SELECT COUNT(*) as cnt FROM inventory_items WHERE is_active = 1 AND current_stock <= minimum_stock").get();
    const unreadNotifRow = db.prepare("SELECT COUNT(*) as cnt FROM notifications WHERE is_read = 0").get();
    const recentHistoryRows = db.prepare(
      `SELECT h.*, d.document_number, d.document_type, d.customer_name
         FROM document_history h
         JOIN documents d ON d.id = h.document_id
         WHERE d.deleted_at IS NULL
         ORDER BY h.id DESC
         LIMIT 15`
    ).all();
    const recentHistory = recentHistoryRows.map((h) => ({
      id: h.id,
      documentId: h.document_id,
      action: h.action,
      previousStatus: h.previous_status,
      newStatus: h.new_status,
      note: h.note,
      createdAt: h.created_at,
      documentNumber: h.document_number,
      documentType: h.document_type,
      customerName: h.customer_name
    }));
    sendJson(res, 200, {
      totalCustomers: totalCustomersRow.cnt,
      totalQuotations,
      approvedQuotations,
      pendingQuotations,
      quotationConversionRate,
      totalInvoices,
      totalRevenueInvoiced,
      paymentsReceived,
      outstandingInvoiceAmount,
      overdueInvoices,
      activeAmcs,
      expiringAmcs,
      openServiceTickets: openTicketsRow.cnt,
      lowStockItems: lowStockRow.cnt,
      unreadNotifications: unreadNotifRow.cnt,
      recentDocuments: allDocs.slice(0, 10),
      recentHistory
    });
    return true;
  }
  if (pathname === "/api/reports" && method === "GET") {
    requireRole(ctx, ["Administrator", "Manager"]);
    const dateFrom = url.searchParams.get("dateFrom") || "";
    const dateTo = url.searchParams.get("dateTo") || "";
    const fy = url.searchParams.get("financialYear") || "all";
    const customerId = url.searchParams.get("customerId") || "";
    const db = getDb();
    const allDocs = db.prepare("SELECT * FROM documents WHERE deleted_at IS NULL ORDER BY updated_at DESC").all().map(mapDocumentRow).filter((d) => {
      if (customerId && d.customerId !== customerId) return false;
      return isWithinFilters(d.documentDate, d.createdAt, dateFrom, dateTo, fy);
    });
    const quotes = allDocs.filter((d) => d.documentType === "quotation");
    const invoices = allDocs.filter((d) => d.documentType === "invoice");
    const monthlyQuoteMap = {};
    for (const q of quotes) {
      const dt = parseFlexibleDate(q.documentDate) || new Date(q.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (!monthlyQuoteMap[key]) monthlyQuoteMap[key] = { month: key, count: 0, approved: 0, totalValue: 0 };
      monthlyQuoteMap[key].count++;
      if (q.status === "Approved" || q.status === "Completed") monthlyQuoteMap[key].approved++;
      monthlyQuoteMap[key].totalValue = round2(monthlyQuoteMap[key].totalValue + q.totalAmount);
    }
    const monthlyInvMap = {};
    for (const inv of invoices.filter((i) => i.status !== "Cancelled" && i.status !== "Rejected")) {
      const dt = parseFlexibleDate(inv.documentDate) || new Date(inv.createdAt);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (!monthlyInvMap[key]) {
        monthlyInvMap[key] = { month: key, count: 0, taxableValue: 0, gstAmount: 0, totalValue: 0, collected: 0 };
      }
      monthlyInvMap[key].count++;
      const netTotal = inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount;
      const taxable = round2(netTotal - inv.gstAmount);
      monthlyInvMap[key].taxableValue = round2(monthlyInvMap[key].taxableValue + taxable);
      monthlyInvMap[key].gstAmount = round2(monthlyInvMap[key].gstAmount + inv.gstAmount);
      monthlyInvMap[key].totalValue = round2(monthlyInvMap[key].totalValue + netTotal);
      monthlyInvMap[key].collected = round2(monthlyInvMap[key].collected + (inv.paymentSummary?.amountReceived ?? 0));
    }
    const custSalesMap = {};
    for (const d of allDocs) {
      const key = d.customerId || d.customerName || "Unassigned";
      if (!custSalesMap[key]) {
        custSalesMap[key] = {
          customerId: d.customerId || "",
          customerName: d.customerName || "Unassigned",
          quotationCount: 0,
          invoiceCount: 0,
          totalInvoiced: 0,
          paymentsReceived: 0,
          outstandingAmount: 0
        };
      }
      if (d.documentType === "quotation") custSalesMap[key].quotationCount++;
      if (d.documentType === "invoice" && d.status !== "Cancelled" && d.status !== "Rejected") {
        custSalesMap[key].invoiceCount++;
        custSalesMap[key].totalInvoiced = round2(
          custSalesMap[key].totalInvoiced + (d.paymentSummary?.netInvoiceTotal ?? d.totalAmount)
        );
        custSalesMap[key].paymentsReceived = round2(
          custSalesMap[key].paymentsReceived + (d.paymentSummary?.amountReceived ?? 0)
        );
        custSalesMap[key].outstandingAmount = round2(
          custSalesMap[key].outstandingAmount + (d.paymentSummary?.outstandingBalance ?? d.totalAmount)
        );
      }
    }
    const outstandingInvoices = invoices.filter(
      (inv) => inv.status !== "Cancelled" && inv.status !== "Rejected" && (inv.paymentSummary?.outstandingBalance ?? 0) > 0.01
    ).map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.documentNumber,
      customerName: inv.customerName,
      documentDate: inv.documentDate,
      dueDate: inv.dueDate || "-",
      invoiceTotal: inv.paymentSummary?.netInvoiceTotal ?? inv.totalAmount,
      amountReceived: inv.paymentSummary?.amountReceived ?? 0,
      outstandingBalance: inv.paymentSummary?.outstandingBalance ?? inv.totalAmount,
      paymentStatus: inv.paymentSummary?.paymentStatus ?? "Unpaid"
    }));
    let totalTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalGst = 0;
    for (const inv of invoices.filter((i) => i.status !== "Cancelled" && i.status !== "Rejected")) {
      const g = inv.gstDetails;
      const taxableVal = g?.subtotal !== void 0 && g?.subtotal !== null ? Number(g.subtotal) : Math.max(0, round2(inv.totalAmount - inv.gstAmount));
      totalTaxable = round2(totalTaxable + taxableVal);
      const hasSplit = g?.cgstAmount !== void 0 || g?.sgstAmount !== void 0 || g?.igstAmount !== void 0;
      if (hasSplit) {
        totalCgst = round2(totalCgst + (Number(g.cgstAmount) || 0));
        totalSgst = round2(totalSgst + (Number(g.sgstAmount) || 0));
        totalIgst = round2(totalIgst + (Number(g.igstAmount) || 0));
      } else if (g?.isInterState) {
        totalIgst = round2(totalIgst + inv.gstAmount);
      } else {
        const half = round2(inv.gstAmount / 2);
        totalCgst = round2(totalCgst + half);
        totalSgst = round2(totalSgst + round2(inv.gstAmount - half));
      }
      totalGst = round2(totalGst + inv.gstAmount);
    }
    const amcContracts = db.prepare("SELECT * FROM amc_contracts ORDER BY expiry_date ASC").all().filter((c) => {
      if (customerId && c.customer_id !== customerId) return false;
      return isWithinFilters(c.start_date, c.created_at, dateFrom, dateTo, fy);
    });
    const amcRevenue = {
      totalContracts: amcContracts.length,
      activeContracts: amcContracts.filter((c) => c.status === "Active" || c.status === "Pending Renewal").length,
      contractValueSubtotal: round2(amcContracts.reduce((s, c) => s + (Number(c.contract_value) || 0), 0)),
      totalGst: round2(amcContracts.reduce((s, c) => s + (Number(c.gst_amount) || 0), 0)),
      totalAmcValue: round2(amcContracts.reduce((s, c) => s + (Number(c.total_value) || 0), 0))
    };
    const now = /* @__PURE__ */ new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const amcExpiryList = amcContracts.map((c) => {
      const exp = parseFlexibleDate(c.expiry_date);
      const daysRemaining = exp ? Math.ceil((exp.getTime() - today.getTime()) / 864e5) : null;
      return {
        id: c.id,
        amcNumber: c.amc_number,
        customerName: c.customer_name,
        capacityLabel: c.capacity_label,
        startDate: c.start_date,
        expiryDate: c.expiry_date,
        totalValue: round2(Number(c.total_value) || 0),
        status: c.status,
        daysRemaining
      };
    });
    const tickets = db.prepare("SELECT * FROM service_tickets ORDER BY created_at DESC").all().filter((t) => {
      if (customerId && t.customer_id !== customerId) return false;
      return isWithinFilters(t.complaint_date, t.created_at, dateFrom, dateTo, fy);
    });
    const servicePerformance = {
      totalTickets: tickets.length,
      openTickets: tickets.filter((t) => !["Resolved", "Closed"].includes(t.status)).length,
      resolvedTickets: tickets.filter((t) => ["Resolved", "Closed"].includes(t.status)).length,
      criticalTickets: tickets.filter((t) => t.priority === "Critical" || t.priority === "High").length,
      byStatus: ["New", "Assigned", "In Progress", "Waiting for Parts", "Resolved", "Closed"].map((st) => ({
        status: st,
        count: tickets.filter((t) => t.status === st).length
      }))
    };
    const invItems = db.prepare("SELECT * FROM inventory_items WHERE is_active = 1 ORDER BY item_name ASC").all();
    const inventorySummary = {
      totalItems: invItems.length,
      lowStockItems: invItems.filter((i) => Number(i.current_stock) <= Number(i.minimum_stock)).length,
      totalPurchaseValuation: round2(
        invItems.reduce((s, i) => s + (Number(i.current_stock) || 0) * (Number(i.purchase_price) || 0), 0)
      ),
      totalSellingValuation: round2(
        invItems.reduce((s, i) => s + (Number(i.current_stock) || 0) * (Number(i.selling_price) || 0), 0)
      ),
      items: invItems.map((i) => ({
        itemCode: i.item_code,
        itemName: i.item_name,
        category: i.category,
        currentStock: Number(i.current_stock),
        minimumStock: Number(i.minimum_stock),
        unit: i.unit,
        purchaseValue: round2((Number(i.current_stock) || 0) * (Number(i.purchase_price) || 0)),
        sellingValue: round2((Number(i.current_stock) || 0) * (Number(i.selling_price) || 0))
      }))
    };
    sendJson(res, 200, {
      monthlyQuotations: Object.values(monthlyQuoteMap).sort((a, b) => a.month.localeCompare(b.month)),
      monthlyInvoices: Object.values(monthlyInvMap).sort((a, b) => a.month.localeCompare(b.month)),
      customerSales: Object.values(custSalesMap).sort((a, b) => b.totalInvoiced - a.totalInvoiced),
      outstandingPayments: outstandingInvoices,
      gstSummary: { totalTaxable, totalCgst, totalSgst, totalIgst, totalGst },
      amcRevenue,
      amcExpiryList,
      servicePerformance,
      inventorySummary
    });
    return true;
  }
  return false;
}

// server/index.ts
var PORT = Number(process.env.PORT || 3001);
var HOST = process.env.HOST || "127.0.0.1";
var DIST_DIR = path5.resolve(process.cwd(), "dist");
var CSRF_EXEMPT_PATHS = /* @__PURE__ */ new Set(["/api/auth/login", "/api/auth/setup", "/api/auth/logout"]);
var MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};
function applySecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}
function serveStatic(res, urlObj) {
  if (!fs6.existsSync(DIST_DIR)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Frontend build not found. Run npm run build first, or use Vite dev server.");
    return;
  }
  let relPath;
  try {
    relPath = decodeURIComponent(urlObj.pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }
  if (relPath === "/") relPath = "/index.html";
  const safePath = path5.normalize(path5.join(DIST_DIR, relPath));
  if (!safePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }
  let filePath = safePath;
  if (!fs6.existsSync(filePath) || fs6.statSync(filePath).isDirectory()) {
    filePath = path5.join(DIST_DIR, "index.html");
  }
  const ext = path5.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=86400"
  });
  fs6.createReadStream(filePath).pipe(res);
}
async function routeApiRequest(ctx) {
  const { url, method, res, ip } = ctx;
  if (!checkRateLimit(`api:${ip}`, 300, 60 * 1e3)) {
    throw new HttpError(429, "Rate limit exceeded. Please slow down requests.");
  }
  if (url.pathname === "/api/health" && method === "GET") {
    const dbHealth = getDatabaseHealth();
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    if (isProd && !dbHealth.connected) {
      sendJson(res, 503, {
        ok: false,
        service: "craft-comfort-hvac",
        environment: "production",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        database: dbHealth,
        error: dbHealth.error || "Production database unavailable"
      });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      service: "craft-comfort-hvac",
      environment: process.env.NODE_ENV || "development",
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      database: dbHealth
    });
    return;
  }
  if (ctx.user && !CSRF_EXEMPT_PATHS.has(url.pathname) && method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    if (!verifyCsrfHeader(ctx)) {
      throw new HttpError(403, "CSRF validation failed. Please refresh and try again.");
    }
  }
  const handlers = [
    handleAuthRoutes,
    handleAdminRoutes,
    handleCrmRoutes,
    handleDocumentRoutes,
    handleFinanceRoutes,
    handleAmcRoutes,
    handleServiceRoutes,
    handleInventoryRoutes,
    handleReportsRoutes
  ];
  for (const handler2 of handlers) {
    if (await handler2(ctx)) {
      return;
    }
  }
  sendJson(res, 404, { error: "API route not found" });
}
var isServerlessInitialized = false;
async function ensureServerlessInitialized() {
  if (!isServerlessInitialized) {
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    if (!isProd) {
      try {
        await runMigrations();
        seedAdminFromEnvIfEmpty();
      } catch (err) {
        console.error("[Craft Comfort API] Local initialization error:", err?.message || err);
      }
    }
    isServerlessInitialized = true;
  }
}
async function handleApiRequest(req, res) {
  applySecurityHeaders(res);
  await ensureServerlessInitialized();
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const method = req.method || "GET";
    const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
    if (isProd && url.pathname !== "/api/health" && !getDatabaseHealth().connected) {
      sendJson(res, 503, {
        error: "Production database unavailable. Supabase PostgreSQL connection is required. Ephemeral SQLite storage is strictly disabled.",
        code: "DATABASE_UNAVAILABLE"
      });
      return;
    }
    const ip = getClientIp(req);
    const sessionInfo = resolveSession(req);
    const ctx = {
      req,
      res,
      url,
      method,
      ip,
      user: sessionInfo.user,
      csrfToken: sessionInfo.csrfToken,
      sessionId: sessionInfo.sessionId
    };
    await routeApiRequest(ctx);
  } catch (err) {
    const statusCode = Number(err?.statusCode) || 500;
    if (statusCode >= 500) {
      console.error("[Craft Comfort API Error]", err?.message || err);
    }
    if (!res.headersSent) {
      const safeMessage = statusCode >= 500 ? "An unexpected internal error occurred. Please try again." : err?.message || "Request failed";
      sendJson(res, statusCode, { error: safeMessage });
    }
  }
}
async function initializeServerApp() {
  await runMigrations();
  seedAdminFromEnvIfEmpty();
  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
      if (url.pathname.startsWith("/api/")) {
        await handleApiRequest(req, res);
        return;
      }
      serveStatic(res, url);
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      if (!res.headersSent) {
        sendJson(res, statusCode, { error: err?.message || "Request failed" });
      }
    }
  });
  return server;
}
var isMainModule = Boolean(
  process.argv[1] && (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}` || process.argv[1].endsWith("index.ts") || process.argv[1].endsWith("server.ts"))
);
if (isMainModule) {
  initializeServerApp().then((server) => {
    startBackupScheduler();
    server.listen(PORT, HOST, () => {
      console.log(`[Craft Comfort API] Enterprise SQLite Server listening on http://${HOST}:${PORT}`);
    });
    const shutdown = () => {
      stopBackupScheduler();
      server.close(() => {
        closeDb();
        process.exit(0);
      });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }).catch((err) => {
    console.error("[Craft Comfort API] Fatal startup failure:", err);
    process.exit(1);
  });
}

// server/serverlessHandler.ts
async function handler(req, res) {
  await handleApiRequest(req, res);
}
export {
  handler as default
};
