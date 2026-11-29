#!/usr/bin/env node
import { convert } from "../src/convert.js"

process.exit(convert(process.argv.slice(2)))
