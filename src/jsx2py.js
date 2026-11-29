// React's components, TSX or JSX, shadcn/ui's first, written as Python for
// Reacthon. Each component file becomes a `.py` of the same components, laid
// out as one writes Python by hand: its JSX a t-string, its imports from
// JavaScript a `__js__`, React's hooks Reacthon's, its own names in
// snake_case. TypeScript's own checker tells what each value is: plain data,
// which Brython hands Python as a dict, or an object. What it cannot write, it
// names rather than guesses: the file is reported and left out.
import ts from 'typescript';
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

class Unsupported extends Error {}

const unsupported = (node, what) => {
    throw new Unsupported(`${what}: ${node.getText().slice(0, 80).replace(/\s+/g, ' ')}`);
};

const WIDTH = 120;
const pad = (level) => '    '.repeat(level);

// Python modules for the JavaScript ones shadcn/ui's sources name: a component
// of its own, or one beside the file, as a block's page imports its form.
// Each table a name of the source looks up holds its own keys alone, as every
// one below: `toString` or `constructor` is none of them.
const PYTHON_MODULES = { __proto__: null, cn: 'utils', '@/lib/utils': 'utils', 'class-variance-authority': 'utils' };
const pythonModule = (from) =>
    PYTHON_MODULES[from] ??
    (from.startsWith('@/components/ui/')
        ? from.slice('@/components/ui/'.length).replace(/-/g, '_')
        : /^\.\/[\w-]+$/.test(from)
          ? from.slice(2).replace(/-/g, '_')
          : null);

// A list's methods that call a function on each item, with its index; that
// hand back a list of the same items; that hand back one of them.
const WALKING_METHODS = new Set(['map', 'filter', 'forEach', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'every', 'flatMap']);
const SAME_LIST_METHODS = new Set(['filter', 'slice', 'concat', 'toSorted', 'toReversed']);
const ITEM_METHODS = new Set(['find', 'findLast', 'at', 'pop', 'shift']);
// The methods that change a list's length.
const LIST_CHANGES = new Set(['push', 'pop', 'shift', 'unshift', 'splice']);

// The name a module gives the value it exports by default with none of its
// own: the module's, `quotes` of quotes.js.
const defaultName = (file) => basename(file.fileName).replace(/\.[jt]sx?$/, '').replace(/-/g, '_');

const ownFile = (declaration) => !declaration.getSourceFile().isDeclarationFile && !/[\\/]node_modules[\\/]/.test(declaration.getSourceFile().fileName);

// Where the project's files name each of its symbols, an import as what it
// imports: once a program.
const REFERENCES = new WeakMap();
const references = (program, checker) => {
    if (REFERENCES.has(program)) return REFERENCES.get(program);

    const found = new Map();
    const look = (node) => {
        if (ts.isIdentifier(node)) {
            let symbol = checker.getSymbolAtLocation(node);

            if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
            if (symbol) (found.get(symbol) ?? found.set(symbol, []).get(symbol)).push(node);
        }
        ts.forEachChild(node, look);
    };

    for (const file of program.getSourceFiles()) if (ownFile(file)) look(file);
    REFERENCES.set(program, found);
    return found;
};

// React's API under Reacthon's names.
const HOOKS = {
    __proto__: null,
    useState: 'use_state',
    useReducer: 'use_reducer',
    useEffect: 'use_effect',
    useLayoutEffect: 'use_layout_effect',
    useMemo: 'use_memo',
    useCallback: 'use_callback',
    useRef: 'use_ref',
    useContext: 'use_context',
    useId: 'use_id',
    createContext: 'create_context',
    memo: 'memo'
};

// The page's own names, from Brython's modules.
// The methods of a list that call their callback before they return.
const CALLED_AT_ONCE = new Set(['map', 'filter', 'flatMap', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'forEach', 'reduce', 'reduceRight', 'sort', 'toSorted']);

// React's own values a component may read, as a library's.
const REACT_VALUES = new Set(['Children', 'Fragment', 'cloneElement', 'isValidElement', 'Suspense', 'StrictMode', 'Profiler', 'Activity', 'ViewTransition']);

const GLOBALS = { __proto__: null, window: ['browser', 'window'], document: ['browser', 'document'], Math: ['javascript', 'Math'], Date: ['javascript', 'Date'] };
const ON_WINDOW = new Set(['navigator', 'setTimeout', 'clearTimeout', 'matchMedia', 'innerWidth', 'Promise']);

// Python's keywords, which no name can be, `from` of a date range, and its own
// functions, which a name would hide: CPython 3.14's keyword.kwlist and the
// lowercase names of dir(builtins). And jsx2py.py's, which the translation calls.
const KEYWORDS = new Set(
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' ')
);
const BUILTINS = new Set(
    [
        'abs aiter all anext any ascii bin bool breakpoint bytearray bytes callable chr classmethod compile complex copyright credits',
        'delattr dict dir divmod enumerate eval exec exit filter float format frozenset getattr globals hasattr hash help hex id input',
        'int isinstance issubclass iter len license list locals map max memoryview min next object oct open ord pow print property',
        'quit range repr reversed round set setattr slice sorted staticmethod str sum super tuple type vars zip',
        'closest sort'
    ]
        .join(' ')
        .split(' ')
);

// A name the Python modules make, as Python spells it: buttonVariants is
// button_variants; a component's, a constant's and a prop's stay as they are.
const spell = (name) => {
    const [, lead, rest] = /^(_*)(.*)$/.exec(name);

    return /^[a-z]/.test(rest) && /[A-Z]/.test(rest)
        ? lead + rest.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z])([A-Z][a-z])/g, '$1_$2').toLowerCase()
        : name;
};

// And one that is Python's own takes a trailing underscore: `list` is list_.
const snake = (name) => {
    const spelled = spell(name);

    return KEYWORDS.has(spelled) || BUILTINS.has(spelled) ? `${spelled}_` : spelled;
};

// Python's precedence, lowest first: an operand goes in parentheses where its
// own binds less than its place asks for.
const LAMBDA = 0;
const WHOLE = 0;
const CONDITIONAL = 1;
const OR = 2;
const AND = 3;
const NOT = 4;
const COMPARE = 5;
const ADD = 10;
const MULTIPLY = 11;
const UNARY = 12;
const AWAIT = 14;
const PRIMARY = 15;

const k = ts.SyntaxKind;
const BINARY = {
    [k.EqualsEqualsEqualsToken]: ['==', COMPARE],
    [k.EqualsEqualsToken]: ['==', COMPARE],
    [k.ExclamationEqualsEqualsToken]: ['!=', COMPARE],
    [k.ExclamationEqualsToken]: ['!=', COMPARE],
    [k.LessThanToken]: ['<', COMPARE],
    [k.GreaterThanToken]: ['>', COMPARE],
    [k.LessThanEqualsToken]: ['<=', COMPARE],
    [k.GreaterThanEqualsToken]: ['>=', COMPARE],
    [k.InKeyword]: ['in', COMPARE],
    [k.AmpersandAmpersandToken]: ['and', AND],
    [k.BarBarToken]: ['or', OR],
    [k.PlusToken]: ['+', ADD],
    [k.MinusToken]: ['-', ADD],
    [k.AsteriskToken]: ['*', MULTIPLY],
    [k.SlashToken]: ['/', MULTIPLY],
    [k.PercentToken]: ['%', MULTIPLY]
};
const ASSIGNMENTS = { [k.EqualsToken]: '=', [k.PlusEqualsToken]: '+=', [k.MinusEqualsToken]: '-=' };
const TYPEOF = { __proto__: null, string: 'str', number: '(int, float)', boolean: 'bool', object: 'dict' };
// The DOM's names that Brython's DOMNode answers its own way: `canvas.width`
// as the style's width, `children` a method, `input.select()` a query.
const DOMNODE_PROPERTIES = new Set(['width', 'height', 'text', 'children']);
const DOMNODE_METHODS = new Set(['select', 'reset']);
const UTILITY_TYPES = new Set(['Partial', 'Required', 'Readonly', 'Pick', 'Omit', 'Record', 'NonNullable', 'PropsWithoutRef']);
// What Python writes as a dict or a set, false where it is empty.
const COLLECTIONS = new Set(['Map', 'Set', 'ReadonlyMap', 'ReadonlySet']);

// Whether a type is of a kind, each of its own if it is a union: `"pear" |
// "fig"` a string as much as `string`, `1 | 2` a number.
const allOf = (type, flag) => (type.isUnion() ? type.types.every((one) => one.flags & flag) : Boolean(type.flags & flag));

const DOM_NAMES = { __proto__: null, className: 'class', htmlFor: 'for' };

const string = (text) => JSON.stringify(text);
const braces = (text) => text.replace(/\\/g, '\\\\').replace(/\{/g, '{{').replace(/\}/g, '}}');
const unwrap = (node) =>
    node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node))
        ? unwrap(node.expression)
        : node;
const isJsx = (node) => {
    const one = unwrap(node);

    return Boolean(one) && (ts.isJsxElement(one) || ts.isJsxSelfClosingElement(one) || ts.isJsxFragment(one));
};
const isFunction = (node) => {
    const one = unwrap(node);

    return Boolean(one) && (ts.isArrowFunction(one) || ts.isFunctionExpression(one));
};
const isAsync = (fn) => Boolean(fn.modifiers?.some((one) => one.kind === k.AsyncKeyword));

// JSX's character references, which its compiler reads as their characters and
// htm leaves as they are written.
const ENTITIES = { __proto__: null, amp: '&', apos: "'", quot: '"', gt: '>', nbsp: ' ' };

function decoded(text) {
    return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, decimal, name) => {
        const one = hex ? String.fromCodePoint(parseInt(hex, 16)) : decimal ? String.fromCodePoint(Number(decimal)) : ENTITIES[name];

        return one === undefined || one === '<' ? unsupported({ getText: () => whole }, 'a character reference') : one;
    });
}

// JSX's text as React reads it: each line trimmed where it meets another, the
// lines left empty dropped, the rest joined by a space.
function jsxText(raw) {
    const lines = raw.split(/\r\n|\n|\r/);
    let text = '';

    lines.forEach((line, at) => {
        let one = line.replace(/\t/g, ' ');

        if (at !== 0) one = one.replace(/^ +/, '');
        if (at !== lines.length - 1) one = one.replace(/ +$/, '');
        if (one) text += (text && at !== 0 ? ' ' : '') + one;
    });

    return decoded(text);
}

// The quotes of a t-string: ones its text does not hold, and where they can be,
// not the ones of the t-string it stands in, which Python 3.12 allows them to be.
function quotes(text, multiline, around) {
    const bare = literal(text);
    const pick = (avoid) =>
        (multiline ? undefined : ['"', "'"].find((one) => one !== avoid && !bare.includes(one))) ??
        ['"""', "'''"].find((one) => one[0] !== avoid && !bare.includes(one) && !bare.endsWith(one[0]));

    return pick(around) ?? pick(null) ?? unsupported({ getText: () => text }, 'a t-string no quotes can hold');
}

// A t-string's text without its fields, where its quotes end it.
function literal(text) {
    let out = '';
    let depth = 0;

    for (let at = 0; at < text.length; at += 1) {
        const one = text[at];

        if (depth === 0 && (text.startsWith('{{', at) || text.startsWith('}}', at))) {
            out += one;
            at += 1;
        } else if (one === '{') {
            depth += 1;
        } else if (one === '}' && depth > 0) {
            depth -= 1;
        } else if (depth === 0) {
            out += one;
        }
    }

    return out;
}

// A regular expression's replace as Python's str methods do it: every `:` of
// /:/g, the `\n` that /\n$/ ends on.
function replaced(regex, replacement) {
    const [, source, flags] = /^\/(.*)\/([a-z]*)$/.exec(regex.text);
    const special = /[\^$.*+?()[\]{}|]/;
    const bare = source.replace(/\\./g, '');
    const text = (one) => one.replace(/\\(.)/g, (whole, letter) => ({ n: '\n', t: '\t' })[letter] ?? letter);

    if (flags === 'g' && !special.test(bare)) return ['replace', text(source)];
    if (flags === '' && source.endsWith('$') && !special.test(bare.slice(0, -1)) && replacement === '') return ['removesuffix', text(source.slice(0, -1))];
    return null;
}

function moduleTranslator(source, checker, program, translated = new Set()) {
    const python = new Map();
    const js = new Map();
    const react = new Map();
    const brython = new Map();
    const hooks = new Set();
    const variantMakers = new Set();
    const imported = new Set();
    const used = new Set();
    const own = new Set();
    let reactNamespace = null;

    const add = (map, from, entry) => map.set(from, [...(map.get(from) ?? []), entry]);
    // React's own value, `Children`, imported by `__js__` as a library's is.
    const reactValue = (local) => {
        if (!js.get('react')?.some((one) => one.local === local)) add(js, 'react', { local, entry: local });
        used.add(local);
        return local;
    };
    // One of jsx2py.py's own, for what Python's or Brython's does otherwise,
    // imported under its own name, which a name of the module's gives way to:
    // of the package, at the version that writes the call, never a copy of
    // the project's.
    const helper = (local) => {
        if (!python.get('jsx2py')?.some((one) => one.local === local)) add(python, 'jsx2py', { local, own: true });
        used.add(local);
    };
    const need = (module, name) => brython.set(module, new Set([...(brython.get(module) ?? []), name]));
    // A file of the project that is Python, translated with this one or before
    // it, its `.py` beside it: imported by its file's name, as Reacthon finds
    // it, `@/components/app-sidebar` as `app_sidebar`.
    const projectModule = (from) => {
        const file = ts.resolveModuleName(from, source.fileName, program.getCompilerOptions(), ts.sys).resolvedModule?.resolvedFileName;

        if (!file || /[\\/]node_modules[\\/]/.test(file) || file.endsWith('.d.ts')) return null;
        return isPython(file) ? pythonName(file) : null;
    };
    const pythonName = (file) => basename(file).replace(/\.[jt]sx?$/, '').replace(/-/g, '_');
    const isPython = (file) => file === source.fileName || translated.has(resolve(file)) || existsSync(join(dirname(file), `${pythonName(file)}.py`));

    // A call of an `async` function of the project's that is Python, which
    // hands back a coroutine.
    const coroutine = (call, seen = new Set()) => {
        let symbol = checker.getSymbolAtLocation(unwrap(call.expression));

        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);

        const declaration = symbol?.valueDeclaration;
        const fn = declaration && ts.isVariableDeclaration(declaration) ? unwrap(declaration.initializer) : declaration;

        if (!fn || !ts.isFunctionLike(fn) || /[\\/]node_modules[\\/]/.test(declaration.getSourceFile().fileName) || !isPython(declaration.getSourceFile().fileName)) return false;
        if (isAsync(fn)) return true;
        if (!fn.body || seen.has(fn)) return false;
        seen.add(fn);

        // One that hands back another's: `return fetchPlanets()`.
        const handsBack = (value) => value && ts.isCallExpression(unwrap(value)) && coroutine(unwrap(value), seen);
        let found = false;
        const look = (node) => {
            if (ts.isReturnStatement(node)) found ||= Boolean(handsBack(node.expression));
            else if (!ts.isFunctionLike(node)) ts.forEachChild(node, look);
        };

        if (ts.isBlock(fn.body)) look(fn.body);
        else found = Boolean(handsBack(fn.body));
        return found;
    };
    // `f().then(done)`, `f().then(done, failed)`, `f().then(done).catch(failed)`
    // and `f().catch(failed)` of such a coroutine: the call and its two ends.
    const promised = (node) => {
        const method = (one, name) => ts.isCallExpression(one) && ts.isPropertyAccessExpression(one.expression) && one.expression.name.text === name;
        const caught = method(node, 'catch') && node.arguments.length === 1 ? node : null;
        const then = caught ? unwrap(caught.expression.expression) : node;
        const call = method(then, 'then') && then.arguments.length <= (caught ? 1 : 2) ? unwrap(then.expression.expression) : caught ? then : null;

        if (!call || !ts.isCallExpression(call) || !coroutine(call)) return null;
        return { call, handlers: [method(then, 'then') ? then.arguments[0] : undefined, caught ? caught.arguments[0] : method(then, 'then') ? then.arguments[1] : undefined] };
    };

    for (const node of source.statements) {
        if (!ts.isImportDeclaration(node)) continue;

        const from = node.moduleSpecifier.text;
        const clause = node.importClause;

        if (clause?.isTypeOnly) continue;
        if (from === 'react') {
            if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) reactNamespace = clause.namedBindings.name.text;
            for (const one of clause?.namedBindings?.elements ?? []) if (!one.isTypeOnly) react.set(one.name.text, (one.propertyName ?? one.name).text);
            continue;
        }

        const pyModule = pythonModule(from) ?? projectModule(from);
        const whole = clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings) ? clause.namedBindings.name.text : null;

        // A default and a namespace import, as `__js__` renames them; the
        // namespace of a Python module, the module itself: `import edition`.
        // A Python module's default is the name it gives what it exports so,
        // `from gallery import Gallery as Album`, or its own for a value of no
        // name, `from quotes import quotes`.
        if (clause?.name && pyModule) {
            const declared = checker.getAliasedSymbol(checker.getSymbolAtLocation(clause.name)).declarations?.[0];
            const named = declared && ts.isExportAssignment(declared) ? defaultName(declared.getSourceFile()) : declared?.name && ts.isIdentifier(declared.name) ? declared.name.text : null;

            if (!named) unsupported(node, 'a default import of Python');
            add(python, pyModule, { local: clause.name.text, name: named });
            own.add(clause.name.text);
        } else if (clause?.name) {
            add(js, from, { local: clause.name.text, entry: `default as ${clause.name.text}` });
        }
        if (whole) add(pyModule ? python : js, pyModule ?? from, pyModule ? { local: whole, whole: true } : { local: whole, entry: `* as ${whole}` });

        for (const one of whole ? [] : (clause?.namedBindings?.elements ?? [])) {
            if (one.isTypeOnly) continue;

            const local = one.name.text;

            imported.add(local);
            if (pyModule) {
                add(python, pyModule, { local });
                own.add(local);
            } else {
                add(js, from, { local, entry: one.propertyName ? `${one.propertyName.text} as ${local}` : local });
            }
            // Another component's variants, `buttonVariants`, take keywords
            // as its own module's do.
            if (pyModule && /Variants$/.test(local)) variantMakers.add(local);
        }
        if (clause?.name) imported.add(clause.name.text);
        if (whole) imported.add(whole);
    }

    for (const node of source.statements) {
        if (ts.isVariableStatement(node)) for (const one of node.declarationList.declarations) if (ts.isIdentifier(one.name)) own.add(one.name.text);
        if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) own.add(node.name.text);
    }

    // --- What a value is ---------------------------------------------------

    const fromLibrary = (declaration) => {
        const file = declaration.getSourceFile();

        return program.isSourceFileDefaultLibrary(file) || /node_modules[\\/]@types[\\/]react[\\/]/.test(file.fileName);
    };

    // Plain data: an object of no class, which Brython hands over as a dict.
    const plain = (type) => {
        if (type.isUnion()) return type.types.filter((one) => !(one.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined))).every(plain);
        if (type.isIntersection()) return type.types.some(plain) && !type.types.some((one) => one.getCallSignatures().length);
        if (type.flags & ts.TypeFlags.NonPrimitive) return true;
        if (!(type.flags & ts.TypeFlags.Object)) return false;
        if (checker.isArrayType(type) || checker.isTupleType(type) || type.getCallSignatures().length || type.getConstructSignatures().length) return false;

        // Partial<T>, Pick<T, K>…: what T is; a Record, plain.
        if (type.aliasSymbol && UTILITY_TYPES.has(type.aliasSymbol.name) && type.aliasSymbol.getDeclarations()?.some(fromLibrary)) {
            return type.aliasSymbol.name === 'Record' || plain(type.aliasTypeArguments[0]);
        }

        const symbol = type.aliasSymbol ?? type.getSymbol();
        const declarations = symbol?.getDeclarations() ?? [];

        if (!libraryData(type) && declarations.some((one) => ts.isClassDeclaration(one) || ts.isClassExpression(one) || fromLibrary(one))) return false;
        if (symbol && symbol.flags & (ts.SymbolFlags.ValueModule | ts.SymbolFlags.Function)) return false;
        return true;
    };

    // An interface of TypeScript's own libs that names data alone, of no class
    // of the browser's and no method: Intl.DateTimeFormatOptions a prop holds,
    // which Reacthon copied, where an IteratorResult a JavaScript call hands
    // back is an object.
    const libraryData = (type) => {
        if (type.isUnion()) return type.types.some(libraryData);

        const symbol = type.aliasSymbol ?? type.getSymbol();
        const declarations = symbol?.getDeclarations() ?? [];

        return (
            declarations.length > 0 &&
            !(symbol.flags & ts.SymbolFlags.Value) &&
            declarations.every((one) => ts.isInterfaceDeclaration(one) && program.isSourceFileDefaultLibrary(one.getSourceFile())) &&
            !type.getProperties().some((one) => checker.getTypeOfSymbol(one).getCallSignatures().length)
        );
    };

    // A type of a package's own with methods: what its JavaScript makes is an
    // object to Python, `table.getAllColumns()`, wherever Reacthon has not
    // copied it. Its data alone, a dict's reads read it, and the dict Python
    // handed the package and reads back as well: `table.state.pagination`.
    const packaged = (type) => inPackage(type) && type.getProperties().some((one) => checker.getTypeOfSymbol(one).getCallSignatures().length);
    const inPackage = (type) => {
        if (type.isIntersection()) return type.types.some(inPackage);

        const symbol = type.aliasSymbol ?? type.getSymbol();

        return Boolean(symbol?.getDeclarations()?.some((one) => /[\\/]node_modules[\\/]/.test(one.getSourceFile().fileName) && !fromLibrary(one)));
    };

    // A component, named as one, by its own name or the declaration's that
    // holds it, through `memo()` or `forwardRef()`, which hands it a ref second.
    const isComponent = (fn) => {
        const wrapper = ts.isCallExpression(fn.parent) && ['memo', 'forwardRef'].includes(reactName(fn.parent.expression)) ? fn.parent : null;
        const holder = (wrapper ?? fn).parent;
        const named = fn.name ?? (ts.isVariableDeclaration(holder) || ts.isPropertyAssignment(holder) ? holder.name : undefined);

        return Boolean(named) && /^[A-Z]/.test(named.getText()) && fn.parameters.length <= (wrapper && reactName(wrapper.expression) === 'forwardRef' ? 2 : 1);
    };

    // How many arguments Python may hand a function a prop of the project's
    // own component holds, where that component calls it itself, as its TSX
    // does, with as many as the prop's type says: `labelFormatter(value,
    // payload)` of a function that reads one. One it hands on to JavaScript,
    // `onClick` to Radix, is cut to the function's arguments at Bryntime's door.
    const calledProp = (component, prop) => {
        const fn = ts.isFunctionDeclaration(component) ? component : ts.isVariableDeclaration(component) ? unwrap(component.initializer ?? component) : null;
        const first = fn && ts.isFunctionLike(fn) ? fn.parameters?.[0] : null;

        if (!first || !fn.body) return false;

        const element = ts.isObjectBindingPattern(first.name) ? first.name.elements.find((one) => (one.propertyName ?? one.name).getText() === prop) : null;
        const local = element && !element.dotDotDotToken ? element.name.getText() : null;
        let called = false;
        const look = (node) => {
            if (ts.isCallExpression(node)) {
                const callee = unwrap(node.expression);

                called ||= local !== null ? ts.isIdentifier(callee) && callee.text === local : ts.isPropertyAccessExpression(callee) && callee.name.text === prop && ts.isIdentifier(first.name);
            }
            if (!called) ts.forEachChild(node, look);
        };

        look(fn.body);
        return called;
    };
    const pythonArity = (fn) => {
        let at = fn;

        while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
        if (!ts.isJsxExpression(at.parent) || !ts.isJsxAttribute(at.parent.parent)) return 0;

        const attribute = at.parent.parent;
        const tag = attribute.parent.parent.tagName;
        let symbol = ts.isIdentifier(tag) && checker.getSymbolAtLocation(tag);

        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);

        const own = symbol?.getDeclarations()?.filter((one) => !/[\\/]node_modules[\\/]/.test(one.getSourceFile().fileName)) ?? [];

        if (!own.some((one) => calledProp(one, attribute.name.getText()))) return 0;

        const type = checker.getContextualType(fn);
        const signatures = type ? checker.getNonNullableType(type).getCallSignatures() : [];

        return Math.max(0, ...signatures.map((one) => (one.getDeclaration()?.parameters?.some((param) => param.dotDotDotToken) ? Infinity : one.getParameters().length)));
    };

    // Whether React renders this `null`: a child of the markup, or what a
    // component hands back, where null and undefined are one empty node, and
    // Python's None says it.
    const rendered = (node) => {
        let at = node;

        while (ts.isParenthesizedExpression(at.parent) || (ts.isConditionalExpression(at.parent) && at.parent.condition !== at)) at = at.parent;
        if (ts.isJsxExpression(at.parent)) return !ts.isJsxAttribute(at.parent.parent);
        if (ts.isReturnStatement(at.parent)) {
            const fn = ts.findAncestor(at.parent, ts.isFunctionLike);

            return Boolean(fn) && isComponent(fn);
        }
        return ts.isArrowFunction(at.parent) && at.parent.body === at && isComponent(at.parent);
    };

    // Whether Reacthon copied a value into Python's dicts and lists: a
    // component's props, and what is read off them, an item of a list of them.
    const copied = (node) => {
        let one = unwrap(node);

        while (ts.isPropertyAccessExpression(one) || ts.isElementAccessExpression(one)) one = unwrap(one.expression);
        if (ts.isCallExpression(one) && ts.isPropertyAccessExpression(one.expression) && ['filter', 'slice', 'find', 'at'].includes(one.expression.name.text)) {
            return copied(one.expression.expression);
        }
        if (!ts.isIdentifier(one)) return false;

        let holder = checker.getSymbolAtLocation(one)?.valueDeclaration;

        while (holder && (ts.isBindingElement(holder) || ts.isObjectBindingPattern(holder) || ts.isArrayBindingPattern(holder))) holder = holder.parent;
        if (holder && ts.isVariableDeclaration(holder)) return Boolean(holder.initializer) && copied(holder.initializer);
        if (!holder || !ts.isParameter(holder)) return false;

        const fn = holder.parent;
        const call = fn.parent;

        if (isComponent(fn)) return fn.parameters[0] === holder;
        return ts.isCallExpression(call) && call.arguments.includes(fn) && ts.isPropertyAccessExpression(call.expression) && copied(call.expression.expression);
    };

    // `never` too, the items of a `useState([])`.
    const known = (type) => (type && !(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) ? type : undefined);
    const typeOf = (node, seen = new Set()) => {
        const type = checker.getTypeAtLocation(node);

        if (known(type) && !hollow(type) && !empty(type)) return type;

        const better = handed(node, seen);

        // A list stays one, where TypeScript narrowed it so: of items known.
        if (!better || (hollow(type) && !itemOf(better)) || empty(better)) return type;
        return better;
    };
    // `any[]`, a list of what TypeScript does not know; `null`, the type of a
    // `createContext(null)`, of a `useState(null)`, before what fills it.
    const hollow = (type) => checker.isArrayType(type) && !itemOf(type);
    const empty = (type) => Boolean(type.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined));
    // A field of a type; of an object the project writes, `{ currentUser }`,
    // what fills it where TypeScript types it null.
    const member = (type, name, seen = new Set()) => {
        const property = type && checker.getPropertyOfType(checker.getNonNullableType(type), name);
        const field = property && checker.getTypeOfSymbol(property);
        const written = property?.valueDeclaration;

        if (field && known(field) && !empty(field) && !hollow(field)) return field;
        if (written && ownFile(written) && (ts.isPropertyAssignment(written) || ts.isShorthandPropertyAssignment(written))) {
            return known(typeOf(ts.isPropertyAssignment(written) ? written.initializer : written.name, seen)) ?? known(field);
        }
        return known(field);
    };
    const itemOf = (type) => {
        const list = type && checker.getNonNullableType(type);

        return list && (checker.isArrayType(list) || checker.isTupleType(list)) ? known(checker.getIndexTypeOfType(list, ts.IndexKind.Number)) : undefined;
    };

    // What JavaScript leaves untyped, a parameter without its type, has the
    // type of what the project hands it: the arguments of its calls, the props
    // of its elements, what a library calls it with, an item of the list a
    // callback walks; and what is read off it, its own.
    const handed = (node, seen) => {
        const one = unwrap(node);

        if (seen.has(one)) return undefined;
        seen.add(one);
        if (ts.isPropertyAccessExpression(one)) {
            const parameter = ts.isIdentifier(one.expression) ? checker.getSymbolAtLocation(one.expression)?.valueDeclaration : undefined;

            return member(typeOf(one.expression, seen), one.name.text, seen) ?? (parameter && ts.isParameter(parameter) && ownFile(parameter) ? fieldOf(parameter, one.name.text, seen) : undefined);
        }
        // `drinks[name]`, a value of an object of them, one of a kind; a
        // character of a string, a string.
        if (ts.isElementAccessExpression(one)) {
            const object = typeOf(one.expression, seen);
            const values = () => (plain(object) ? agreed(checker.getPropertiesOfType(checker.getNonNullableType(object)).map((each) => known(checker.getTypeOfSymbol(each))).filter(Boolean)) : undefined);

            if (allOf(checker.getNonNullableType(object), ts.TypeFlags.StringLike)) return checker.getStringType();
            return itemOf(object) ?? (ts.isStringLiteralLike(one.argumentExpression) ? member(object, one.argumentExpression.text, seen) : values());
        }
        if (ts.isCallExpression(one) && ts.isPropertyAccessExpression(one.expression)) {
            const list = typeOf(one.expression.expression, seen);
            const method = one.expression.name.text;

            if (SAME_LIST_METHODS.has(method) && itemOf(list)) return checker.getNonNullableType(list);
            if (ITEM_METHODS.has(method)) return itemOf(list);

            // `name.split(" ")`, what a method of no type parameter hands back.
            const signature = member(checker.getApparentType(checker.getNonNullableType(list)), method)?.getCallSignatures()[0];

            return signature && !signature.getTypeParameters()?.length ? known(signature.getReturnType()) : undefined;
        }
        // `showActive ? activeTodos : todos`, `saved ?? todos`: either of them.
        if (ts.isConditionalExpression(one)) return agreed([one.whenTrue, one.whenFalse].map((each) => known(typeOf(each, seen))).filter(Boolean));
        if (ts.isBinaryExpression(one) && [k.QuestionQuestionToken, k.BarBarToken].includes(one.operatorToken.kind)) {
            return agreed([one.left, one.right].map((each) => known(typeOf(each, seen))).filter((each) => each && !empty(each)));
        }
        // `{ ...todo, title }`, which an untyped `todo` leaves untyped: what it
        // spreads.
        if (ts.isObjectLiteralExpression(one)) {
            return agreed(one.properties.filter(ts.isSpreadAssignment).map((each) => known(typeOf(each.expression, seen))).filter(Boolean));
        }
        // `[...artists, { id, name }]`, a list of the items it is written with.
        if (ts.isArrayLiteralExpression(one)) {
            const items = one.elements.map((each) => (ts.isSpreadElement(each) ? itemOf(typeOf(each.expression, seen)) : known(typeOf(each, seen)))).filter(Boolean);
            const item = agreed(items);

            return item && checker.createArrayType(item);
        }
        if (ts.isCallExpression(one) && hookName(one.expression) === 'useContext' && one.arguments[0]) return provided(one.arguments[0], seen);
        if (ts.isCallExpression(one)) {
            const fn = hookName(one.expression) === 'useMemo' && one.arguments[0] ? unwrap(one.arguments[0]) : projectFunction(one.expression);

            if (fn && ts.isFunctionLike(fn)) return returnType(fn, seen);

            // A function a prop holds, `createConnection(roomId)`: what its type
            // hands back.
            const signature = checker.getNonNullableType(typeOf(one.expression, seen)).getCallSignatures()[0];

            return signature && known(signature.getReturnType());
        }

        const declaration = ts.isIdentifier(one) ? checker.getSymbolAtLocation(one)?.valueDeclaration : undefined;

        return declaration && ownFile(declaration) ? declared(declaration, seen) : undefined;
    };
    const aliased = (name) => {
        const symbol = ts.isIdentifier(name) ? checker.getSymbolAtLocation(name) : undefined;

        return symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    };
    // React's hook a name calls, in whichever file it is.
    const hookName = (callee) => {
        const symbol = aliased(ts.isPropertyAccessExpression(callee) ? callee.name : callee);

        return symbol?.getDeclarations()?.some(fromLibrary) ? symbol.name : null;
    };
    // The function of the project's a name calls, imported or not, a
    // component through `memo()` or `forwardRef()`.
    const projectFunction = (callee) => {
        const declaration = aliased(callee)?.valueDeclaration;
        let fn = declaration && ts.isVariableDeclaration(declaration) ? declaration.initializer && unwrap(declaration.initializer) : declaration;

        if (fn && ts.isCallExpression(fn) && ['memo', 'forwardRef'].includes(hookName(fn.expression)) && fn.arguments[0]) fn = unwrap(fn.arguments[0]);
        return fn && ownFile(fn) && (ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn) || ts.isArrowFunction(fn)) ? fn : undefined;
    };
    // The calls of the function a value is: called where it stands, by the name
    // it is given, or where the function that hands it back is called, a hook
    // of the project's own, `useTasksDispatch()`.
    const valueCalls = (value, seen = new Set()) => {
        let at = value;

        while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
        if (seen.has(at)) return [];
        seen.add(at);

        const parent = at.parent;

        if (ts.isCallExpression(parent) && parent.expression === at) return [parent];
        if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) {
            return (references(program, checker).get(checker.getSymbolAtLocation(parent.name)) ?? []).flatMap((use) =>
                ts.isCallExpression(use.parent) && use.parent.expression === use ? [use.parent] : use === parent.name ? [] : handedCalls(use),
            );
        }

        const fn = ts.isReturnStatement(parent) ? ts.findAncestor(parent, ts.isFunctionLike) : ts.isArrowFunction(parent) && parent.body === at ? parent : null;

        return fn ? usesOf(fn).flatMap((use) => (ts.isCallExpression(use.parent) && use.parent.expression === use ? valueCalls(use.parent, seen) : [])) : [];
    };
    // The calls of a function the project hands to another of its own, by a
    // prop of its element or an argument of its call: `renderItem(item)` in
    // List, of `<List renderItem={(product) => …} />`.
    const handedCalls = (holder, seen = new Set()) => {
        const parent = holder.parent;
        const attribute = ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent) ? parent.parent : null;

        // `<TasksDispatchContext value={dispatch}>`: called where the context
        // is read, `const dispatch = useContext(TasksDispatchContext)`.
        if (attribute?.name.getText() === 'value') {
            const tag = attribute.parent.parent.tagName;
            const context = aliased(ts.isPropertyAccessExpression(tag) && tag.name.text === 'Provider' ? tag.expression : tag);
            const made = context?.valueDeclaration;
            const calls = (name) => (references(program, checker).get(checker.getSymbolAtLocation(name)) ?? []).filter((use) => ts.isCallExpression(use.parent) && use.parent.expression === use).map((use) => use.parent);

            if (made && ts.isVariableDeclaration(made) && made.initializer && ts.isCallExpression(unwrap(made.initializer)) && hookName(unwrap(made.initializer).expression) === 'createContext') {
                return (references(program, checker).get(context) ?? []).flatMap((use) => {
                    const read = use.parent;

                    return ts.isCallExpression(read) && read.arguments[0] === use && hookName(read.expression) === 'useContext' ? valueCalls(read) : [];
                });
            }
        }
        const target = attribute ? projectFunction(attribute.parent.parent.tagName) : ts.isCallExpression(parent) && parent.expression !== holder ? projectFunction(parent.expression) : undefined;
        const slot = attribute ? target?.parameters[0] : target?.parameters[parent.arguments.indexOf(holder)];

        if (!slot) return [];

        const prop = attribute?.name.getText();
        const receiver = !attribute ? slot.name : ts.isObjectBindingPattern(slot.name) ? slot.name.elements.find((one) => (one.propertyName ?? one.name).getText() === prop)?.name : slot.name;

        if (!receiver || !ts.isIdentifier(receiver) || seen.has(receiver)) return [];
        seen.add(receiver);
        return (references(program, checker).get(checker.getSymbolAtLocation(receiver)) ?? []).flatMap((use) => {
            // `props.renderItem(item)`, of props whole.
            const callee = attribute && receiver === slot.name && ts.isPropertyAccessExpression(use.parent) && use.parent.name.text === prop ? use.parent : use;

            // Handed on again, `onChange={onChangeTodo}`: called by the next.
            if (ts.isCallExpression(callee.parent) && callee.parent.expression === callee) return [callee.parent];
            return callee === receiver ? [] : handedCalls(callee, seen);
        });
    };
    // What it hands back, by its returns.
    const returnType = (fn, seen) => {
        if (!fn.body) return undefined;
        if (!ts.isBlock(fn.body)) return known(typeOf(fn.body, seen));

        const found = [];
        const look = (node) => {
            if (ts.isReturnStatement(node) && node.expression) found.push(known(typeOf(node.expression, seen)));
            else if (!ts.isFunctionLike(node)) ts.forEachChild(node, look);
        };

        look(fn.body);
        return agreed(found.filter(Boolean));
    };
    // A context's value, what its providers hand: `<UserContext value={…}>`,
    // `<UserContext.Provider value={…}>`.
    const provided = (context, seen) => {
        const symbol = aliased(unwrap(context));

        return agreed(
            ((symbol && references(program, checker).get(symbol)) ?? []).flatMap((use) => {
                const tag = ts.isPropertyAccessExpression(use.parent) && use.parent.name.text === 'Provider' ? use.parent : use;
                const element = tag.parent;

                if (!(ts.isJsxOpeningElement(element) || ts.isJsxSelfClosingElement(element)) || element.tagName !== tag) return [];

                const value = element.attributes.properties.find((one) => ts.isJsxAttribute(one) && one.name.getText() === 'value')?.initializer;

                return value && ts.isJsxExpression(value) && value.expression ? [known(typeOf(value.expression, seen))].filter(Boolean) : [];
            }),
        );
    };
    // The state a `useReducer(reducer, arg, init)` starts from: its argument,
    // or what its third makes of it.
    const reducerStart = (call, seen) => {
        const [, arg, init] = call.arguments.map((one) => unwrap(one));
        const maker = init && (isFunction(init) ? init : projectFunction(init));

        return maker ? returnType(maker, seen) : arg && known(typeOf(arg, seen));
    };
    // `let currentPerson;`, what the project writes in it.
    const assigned = (name, seen) =>
        agreed(
            (references(program, checker).get(checker.getSymbolAtLocation(name)) ?? []).flatMap((use) => {
                const write = use.parent;

                return ts.isBinaryExpression(write) && write.left === use && write.operatorToken.kind === k.EqualsToken ? [known(typeOf(write.right, seen))].filter(Boolean) : [];
            }),
        );
    // A state's value, what its setter is handed where its first is empty:
    // `useState(null)`, then `setCurrentUser({ name })`; a list, what is
    // pushed on it.
    const stated = (pattern, seen) => {
        const [state, setter] = pattern.elements;
        const handed_ =
            setter && ts.isBindingElement(setter) && ts.isIdentifier(setter.name)
                ? (references(program, checker).get(checker.getSymbolAtLocation(setter.name)) ?? []).flatMap((use) => {
                      const call = use.parent;
                      const value = ts.isCallExpression(call) && call.expression === use && call.arguments[0] && unwrap(call.arguments[0]);

                      if (!value) return [];
                      return [isFunction(value) ? returnType(value, seen) : known(typeOf(value, seen))].filter((one) => one && !empty(one) && !hollow(one));
                  })
                : [];

        return agreed(handed_) ?? (state && ts.isBindingElement(state) && ts.isIdentifier(state.name) ? grown(state.name, seen) : undefined);
    };
    // `let chemists = []`, `new Array(count)`, a list of what the project
    // pushes on it or writes in it.
    const grown = (name, seen) => {
        const pushed = (references(program, checker).get(checker.getSymbolAtLocation(name)) ?? []).flatMap((use) => {
            const access = use.parent;
            const written = access.parent;

            if (ts.isElementAccessExpression(access) && access.expression === use && ts.isBinaryExpression(written) && written.left === access && written.operatorToken.kind === k.EqualsToken) {
                return [known(typeOf(written.right, seen))].filter(Boolean);
            }
            if (!ts.isPropertyAccessExpression(access) || access.expression !== use || access.name.text !== 'push' || !ts.isCallExpression(written)) return [];
            return written.arguments.map((one) => known(typeOf(one, seen))).filter(Boolean);
        });
        const item = agreed(pushed);

        return item && checker.createArrayType(item);
    };
    const declared = (declaration, seen) => {
        if (ts.isParameter(declaration)) return parameterType(declaration, seen);
        if (ts.isVariableDeclaration(declaration)) {
            const value = declaration.initializer && unwrap(declaration.initializer);

            const empty = value && ((ts.isArrayLiteralExpression(value) && value.elements.length === 0) || ((ts.isNewExpression(value) || ts.isCallExpression(value)) && value.expression.getText() === 'Array'));

            if (empty && ts.isIdentifier(declaration.name)) return grown(declaration.name, seen);
            if (!value && ts.isIdentifier(declaration.name)) return assigned(declaration.name, seen);
            return value && known(typeOf(value, seen));
        }
        if (!ts.isBindingElement(declaration) || declaration.dotDotDotToken) return undefined;

        const pattern = declaration.parent;
        const holder = pattern.parent;
        const name = (declaration.propertyName ?? declaration.name).getText();

        if (ts.isParameter(holder)) return ts.isArrayBindingPattern(pattern) ? itemOf(parameterType(holder, seen)) : fieldOf(holder, name, seen);

        // `const [todos, setTodos] = useState(createTodos)`: its first value
        // or what its function makes.
        const call = ts.isVariableDeclaration(holder) && holder.initializer && unwrap(holder.initializer);
        const first = call && ts.isCallExpression(call) && pattern.elements[0] === declaration && { useState: 0, useReducer: 1 }[hookName(call.expression)];
        const initial = first !== undefined && first !== false ? call.arguments[first] && unwrap(call.arguments[first]) : undefined;

        if (initial && hookName(call.expression) === 'useReducer') return reducerStart(call, seen);
        if (initial) {
            // `useState(setupCatList)`, a function React calls first.
            const lazy = hookName(call.expression) === 'useState' && (isFunction(initial) ? initial : projectFunction(initial));
            const start = lazy ? returnType(lazy, seen) : known(typeOf(initial, seen));

            return start && !empty(start) && !hollow(start) ? start : (hookName(call.expression) === 'useState' && stated(pattern, seen)) || start;
        }

        const whole = ts.isVariableDeclaration(holder) ? holder.initializer && typeOf(holder.initializer, seen) : declared(holder, seen);

        return ts.isArrayBindingPattern(pattern) ? itemOf(whole) : member(whole, name, seen);
    };
    // Handed both plain data and an object, it is neither for sure.
    const agreed = (found) => (new Set(found.map(plain)).size === 1 ? found[0] : undefined);
    // Where the project names a function, its declaration's own name aside:
    // a component through `memo()` or `forwardRef()`.
    const usesOf = (fn) => {
        let holder = fn;

        while (ts.isParenthesizedExpression(holder.parent) || (ts.isCallExpression(holder.parent) && ['memo', 'forwardRef'].includes(hookName(holder.parent.expression)))) {
            holder = holder.parent;
        }

        const name = ts.isFunctionDeclaration(fn) ? fn.name : ts.isVariableDeclaration(holder.parent) ? holder.parent.name : undefined;
        const symbol = name && ts.isIdentifier(name) ? checker.getSymbolAtLocation(name) : undefined;
        // `export default function TodoList`, imported as the module's default.
        const symbols = symbol ? new Set([symbol, checker.getExportSymbolOfSymbol(symbol)]) : new Set();
        const uses = [...symbols].flatMap((one) => references(program, checker).get(one) ?? []);

        // `export default memo(List)`, `const Row = memo(RowOf)`: the names of
        // the component it wraps.
        for (const use of uses) {
            const wrapper = use.parent;

            if (!ts.isCallExpression(wrapper) || wrapper.arguments[0] !== use || !['memo', 'forwardRef'].includes(hookName(wrapper.expression))) continue;
            if (ts.isExportAssignment(wrapper.parent)) symbols.add(checker.getSymbolAtLocation(wrapper.getSourceFile())?.exports?.get('default'));
            if (ts.isVariableDeclaration(wrapper.parent)) symbols.add(checker.getSymbolAtLocation(wrapper.parent.name));
        }
        return [...symbols].filter(Boolean).flatMap((one) => references(program, checker).get(one) ?? []).filter((use) => use !== name);
    };
    const parameterType = (parameter, seen) => {
        const fn = parameter.parent;
        const at = fn.parameters.indexOf(parameter);
        let holder = fn;

        while (ts.isParenthesizedExpression(holder.parent)) holder = holder.parent;

        const call = holder.parent;

        if (ts.isCallExpression(call) && call.arguments[0] === holder && ts.isPropertyAccessExpression(call.expression) && WALKING_METHODS.has(call.expression.name.text)) {
            const list = typeOf(call.expression.expression, seen);

            if (itemOf(list)) return at === 0 ? itemOf(list) : at === 1 ? checker.getNumberType() : undefined;
        }

        // A reducer, React's useReducer() hands the state it starts from and
        // the actions its dispatch is handed: `dispatch({ type: 'added' })`.
        const reduced = [holder, ...usesOf(fn)].flatMap((use) => {
            const call = use.parent;

            if (!ts.isCallExpression(call) || call.arguments[0] !== use || hookName(call.expression) !== 'useReducer') return [];
            if (at === 0) return [reducerStart(call, seen)].filter(Boolean);

            const pattern = ts.isVariableDeclaration(call.parent) && ts.isArrayBindingPattern(call.parent.name) ? call.parent.name : null;
            const dispatch = pattern?.elements[1];

            if (!dispatch || !ts.isBindingElement(dispatch) || !ts.isIdentifier(dispatch.name)) return [];

            // Called where it is, or by the component it is handed to.
            const uses = references(program, checker).get(checker.getSymbolAtLocation(dispatch.name)) ?? [];
            const calls = [...uses.filter((one) => ts.isCallExpression(one.parent) && one.parent.expression === one).map((one) => one.parent), ...uses.flatMap((one) => handedCalls(one))];

            return calls.flatMap((one) => (one.arguments[0] ? [known(typeOf(one.arguments[0], seen))].filter(Boolean) : []));
        });

        if (reduced.length) return agreed(reduced);

        // Handed in place, or by its name: `onToggleStar={handleStar}`.
        const calls = [holder, ...usesOf(fn)].flatMap((one) => handedCalls(one));

        if (calls.length) return agreed(calls.map((one) => one.arguments[at] && known(typeOf(one.arguments[at], seen))).filter(Boolean));
        return agreed(
            usesOf(fn).flatMap((use) => {
                const parent = use.parent;

                if (ts.isCallExpression(parent) && parent.expression === use) return [parent.arguments[at] && known(typeOf(parent.arguments[at], seen))].filter(Boolean);
                if (ts.isJsxOpeningLikeElement(parent) || ts.isJsxClosingElement(parent) || !ts.isExpression(use)) return [];

                const context = checker.getContextualType(use);
                const signature = context && checker.getNonNullableType(context).getCallSignatures()[0];
                const one = signature?.parameters[at];

                return [one && known(checker.getTypeOfSymbolAtLocation(one, use))].filter(Boolean);
            }),
        );
    };
    // A field of what a parameter is handed; of a component's props, the value
    // of the attribute of its elements, which TypeScript leaves untyped where
    // the component's props are.
    const fieldOf = (parameter, name, seen) => {
        const fn = parameter.parent;
        const props =
            fn.parameters[0] === parameter
                ? usesOf(fn).flatMap((use) => {
                      const element = use.parent;

                      if (!(ts.isJsxOpeningElement(element) || ts.isJsxSelfClosingElement(element)) || element.tagName !== use) return [];

                      // The last that names it, an attribute or a spread one, `{...recipe}`.
                      const attribute = element.attributes.properties.findLast(
                          (one) => (ts.isJsxAttribute(one) && one.name.getText() === name) || (ts.isJsxSpreadAttribute(one) && member(typeOf(one.expression, seen), name, seen))
                      );
                      const value = attribute && ts.isJsxAttribute(attribute) ? attribute.initializer : undefined;
                      const type = !attribute
                          ? undefined
                          : ts.isJsxSpreadAttribute(attribute)
                            ? member(typeOf(attribute.expression, seen), name, seen)
                            : !value
                              ? checker.getBooleanType()
                              : ts.isJsxExpression(value)
                                ? value.expression && known(typeOf(value.expression, seen))
                                : checker.getStringType();

                      return type ? [type] : [];
                  })
                : [];

        return agreed(props) ?? member(parameterType(parameter, seen), name, seen);
    };
    // What TypeScript does not type, read from plain data, is plain data too:
    // Brython hands it over whole.
    const isDict = (node) => {
        const type = checker.getNonNullableType(typeOf(node));
        const one = unwrap(node);

        if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
            return (ts.isIdentifier(one) && copied(one)) || ((ts.isPropertyAccessExpression(one) || ts.isElementAccessExpression(one)) && isDict(one.expression));
        }
        return plain(type) && (!(packaged(type) || libraryData(type)) || copied(node));
    };
    const nullable = (node) => {
        const type = typeOf(node);

        return Boolean(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) || (type.isUnion() && type.types.some((one) => one.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void)));
    };
    // A list or a str, or a union of them, the lists of differing rows of a
    // list of objects written each its own way.
    const sizedType = (type) =>
        type.isUnion() ? type.types.every(sizedType) : checker.isArrayType(type) || checker.isTupleType(type) || Boolean(type.flags & ts.TypeFlags.StringLike);
    // A prop of no type that a list's method is called on: Reacthon's copy, a list.
    const sized = (node) => sizedType(checker.getNonNullableType(typeOf(node))) || (!known(typeOf(node)) && ts.isIdentifier(unwrap(node)) && copied(unwrap(node)));
    // An object whose keys may be an array's indices, `{ "2": …, "1": … }`,
    // which JavaScript lists first, from the least: a Record, an object of an
    // index's type, of a key written so, or of a type unknown.
    const indexKeyed = (node) => {
        const type = checker.getNonNullableType(typeOf(node));
        const parts = type.isUnion() ? type.types : [type];

        if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return true;
        return parts.some((one) => checker.getIndexInfosOfType(one).length > 0 || checker.getPropertiesOfType(one).some((each) => /^(0|[1-9][0-9]*)$/.test(each.name)));
    };
    // A value Python holds as a list, a dict or a set, which JavaScript's ===
    // compares by identity, where Python's == compares what it holds.
    const container = (node) => {
        const type = checker.getNonNullableType(typeOf(node));
        const parts = type.isUnion() ? type.types : [type];

        if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return false;
        return parts.every((one) => checker.isArrayType(one) || checker.isTupleType(one) || COLLECTIONS.has(one.getSymbol()?.name)) || isDict(node);
    };
    // A list, a dict or a set, which Python holds false empty and JavaScript
    // true: a test reads whether it is there. One that may be a str, a number
    // or a boolean instead, JavaScript tests each its own way.
    const emptiable = (node) => {
        const type = checker.getNonNullableType(typeOf(node));
        const parts = type.isUnion() ? type.types : [type];
        const empty = (one) =>
            checker.isArrayType(one) ||
            (checker.isTupleType(one) && one.target.minLength === 0) ||
            COLLECTIONS.has(one.getSymbol()?.name) ||
            (isDict(node) && checker.getPropertiesOfType(one).every((each) => each.flags & ts.SymbolFlags.Optional));

        if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown) || !parts.some(empty)) return false;
        if (parts.some((one) => one.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.EnumLike))) {
            unsupported(node, 'a test of a list, a dict or a set, or else of a value');
        }
        return true;
    };
    // Whether a value is there: not undefined, nor null where it can be.
    const there = (subject, node, negated = false) => {
        const type = typeOf(node);

        if (!(type.isUnion() && type.types.some((one) => one.flags & ts.TypeFlags.Null))) return [`${subject} is ${negated ? '' : 'not '}None`, COMPARE];
        need('javascript', 'NULL');
        return [`${subject} ${negated ? 'in' : 'not in'} (None, NULL)`, COMPARE];
    };
    // A value as a test reads it, an if's, a ternary's, a filter's: `a && b`
    // and `a || b` by the test of each.
    const truth = (node, cx, level = WHOLE) => {
        const one = unwrap(node);
        const logical = ts.isBinaryExpression(one) && [k.AmpersandAmpersandToken, k.BarBarToken].includes(one.operatorToken.kind) && BINARY[one.operatorToken.kind];
        const [text, at] = logical
            ? [`${truth(one.left, cx, logical[1])} ${logical[0]} ${truth(one.right, cx, logical[1] + 1)}`, logical[1]]
            : emptiable(one)
              ? there(expr(one, cx, COMPARE + 1), one)
              : emit(node, cx);

        return at < level ? `(${text})` : text;
    };
    const numeric = (node) => allOf(checker.getNonNullableType(typeOf(node)), ts.TypeFlags.NumberLike);
    const boolean = (node) => allOf(checker.getNonNullableType(typeOf(node)), ts.TypeFlags.BooleanLike);
    const textual = (node) => allOf(checker.getNonNullableType(typeOf(node)), ts.TypeFlags.StringLike);
    // A value as JavaScript writes it as text: a str as it is, any other by
    // jsx2py.py's to_string(), `true` and `null`, `NaN`, `1` of 1.0, a list's
    // items.
    const asText = (node, cx, level) => {
        if (textual(node) && !nullable(node)) return expr(node, cx, level);
        helper('to_string');
        return `to_string(${expr(node, cx)})`;
    };
    // An element of the page, which Brython hands over as its DOMNode.
    const domElement = (node) => {
        const symbol = checker.getNonNullableType(typeOf(node)).getSymbol();

        return Boolean(symbol && /Element$/.test(symbol.name) && symbol.getDeclarations()?.some(fromLibrary));
    };
    const optional = (object, name) => {
        const property = checker.getPropertyOfType(checker.getNonNullableType(typeOf(object)), name);

        return !property || Boolean(property.flags & ts.SymbolFlags.Optional);
    };
    // The default a component gives a prop it destructures, `isActive = false`:
    // JavaScript applies it to a prop handed as undefined, Python not to one
    // handed None.
    const propDefault = (tag, prop, cx) => {
        let symbol = checker.getSymbolAtLocation(tag);

        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);

        const declaration = symbol?.valueDeclaration;
        const pattern = declaration && ts.isFunctionDeclaration(declaration) ? declaration.parameters[0]?.name : undefined;
        const one = pattern && ts.isObjectBindingPattern(pattern) ? pattern.elements.find((element) => (element.propertyName ?? element.name).getText() === prop) : undefined;

        return one?.initializer && constant(one.initializer) ? expr(one.initializer, cx) : null;
    };

    // --- Names ---------------------------------------------------------------

    const reactName = (callee) => {
        if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === reactNamespace) return callee.name.text;
        if (ts.isIdentifier(callee) && react.has(callee.text)) return react.get(callee.text);
        return null;
    };

    // `memo(function Row(...) {...})`, React's memo of one component: that
    // function, which Python writes as a def under `@memo`.
    const memoized = (value) => {
        const made = value && unwrap(value);

        if (!made || !ts.isCallExpression(made) || reactName(made.expression) !== 'memo' || made.arguments.length !== 1 || !isFunction(made.arguments[0])) return null;
        hooks.add('memo');
        return unwrap(made.arguments[0]);
    };
    // `React.forwardRef((props, ref) => …)`, a component that takes `ref` as
    // React 19 hands it, among its props.
    const forwarded = (value) => {
        const made = value && unwrap(value);

        if (!made || !ts.isCallExpression(made) || reactName(made.expression) !== 'forwardRef' || made.arguments.length !== 1 || !isFunction(made.arguments[0])) return null;
        return unwrap(made.arguments[0]);
    };

    const name = (node, cx) => {
        const text = node.text;

        if (cx.aliases?.has(text)) return cx.aliases.get(text);
        if (text === 'undefined') return 'None';
        if (cx.scope.has(text)) {
            used.add(text);
            return snake(text);
        }
        if (GLOBALS[text]) {
            need(...GLOBALS[text]);
            return GLOBALS[text][1];
        }
        if (ON_WINDOW.has(text)) {
            need('browser', 'window');
            return `window.${text}`;
        }
        // Any other global of the browser's or of the language's, `URL`, `Blob`
        // or `Set`, TypeScript's own libraries declare: the window's.
        if (checker.getSymbolAtLocation(node)?.getDeclarations()?.some((one) => /[\\/]typescript[\\/]lib[\\/]lib\.[\w.]+\.d\.ts$/.test(one.getSourceFile().fileName))) {
            need('browser', 'window');
            return `window.${text}`;
        }
        // React's own imported by its name, `Children`, `<Suspense>`.
        if (REACT_VALUES.has(react.get(text))) return reactValue(react.get(text));
        used.add(text);
        return text;
    };

    const isVariantCall = (node) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && variantMakers.has(node.expression.text);

    // --- Expressions -----------------------------------------------------------

    // An expression and how tightly it binds.
    const emit = (node, cx) => {
        if (!cx.inChain && node.flags & ts.NodeFlags.OptionalChain && (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node))) {
            const [whole, guards] = chain(node, cx);

            return guards.length ? [`${whole} if ${guards.join(' and ')} else None`, CONDITIONAL] : [whole, PRIMARY];
        }

        const inner = { ...cx, inChain: false };

        switch (node.kind) {
            case k.StringLiteral:
            case k.NoSubstitutionTemplateLiteral:
                return [string(node.text), PRIMARY];
            case k.NumericLiteral:
                return [node.text, PRIMARY];
            case k.TrueKeyword:
                return ['True', PRIMARY];
            case k.FalseKeyword:
                return ['False', PRIMARY];
            // `await p`, in the `async def` its function becomes.
            case k.AwaitExpression:
                return [`await ${expr(node.expression, inner, PRIMARY)}`, AWAIT];
            // `void x`, x read and None handed back, JavaScript's undefined.
            case k.VoidExpression:
                return [`(${expr(node.expression, inner)}, None)[1]`, PRIMARY];
            // JavaScript's own, which Python's `re`, not shipped, would not be.
            case k.RegularExpressionLiteral: {
                const [, pattern, flags] = /^\/(.*)\/(\w*)$/s.exec(node.text);

                need('browser', 'window');
                return [`window.RegExp.new(${string(pattern)}${flags ? `, ${string(flags)}` : ''})`, PRIMARY];
            }
            // null is javascript.NULL, undefined None, as Bryntime hands them.
            case k.NullKeyword:
                if (rendered(node)) return ['None', PRIMARY];
                need('javascript', 'NULL');
                return ['NULL', PRIMARY];
            case k.Identifier:
                return [name(node, cx), PRIMARY];
            case k.ThisKeyword:
                return cx.self ? ['self', PRIMARY] : unsupported(node, 'a this outside a method');
            // `super.start()`; `super(message)`, its call, is its `__init__`'s.
            case k.SuperKeyword:
                return [ts.isCallExpression(node.parent) && node.parent.expression === node ? 'super().__init__' : 'super()', PRIMARY];
            case k.ParenthesizedExpression:
            case k.AsExpression:
            case k.NonNullExpression:
            case k.SatisfiesExpression:
            case k.TypeAssertionExpression:
                return emit(node.expression, cx);
            case k.PropertyAccessExpression:
                return property(node, cx, 'read');
            case k.ElementAccessExpression:
                return element(node, cx, 'read');
            case k.CallExpression:
                return call(node, cx);
            case k.NewExpression:
                return construct(node, inner);
            case k.PrefixUnaryExpression:
                return prefix(node, inner);
            case k.PostfixUnaryExpression:
                if (counted(node)) return counter(node, inner);
                return unsupported(node, 'an operator');
            case k.BinaryExpression:
                return binary(node, inner);
            case k.ConditionalExpression:
                return [
                    `${expr(node.whenTrue, inner, OR)} if ${truth(node.condition, inner, OR)} else ${expr(node.whenFalse, inner, CONDITIONAL)}`,
                    CONDITIONAL
                ];
            case k.TemplateExpression: {
                // The text escaped, the fields as they are, which Python 3.12
                // lets hold quotes of their own.
                const text = (one) =>
                    one
                        .replace(/\\/g, '\\\\')
                        .replace(/"/g, '\\"')
                        .replace(/\n/g, '\\n')
                        .replace(/\r/g, '\\r')
                        .replace(/\t/g, '\\t')
                        .replace(/\{/g, '{{')
                        .replace(/\}/g, '}}');
                let out = text(node.head.text);

                // Each value as JavaScript writes it: `true`, not `True`.
                for (const span of node.templateSpans) {
                    const value = asText(span.expression, inner);

                    out += `{${value.startsWith('{') ? ` ${value} ` : value}}${text(span.literal.text)}`;
                }
                return [`f"${out}"`, PRIMARY];
            }
            case k.TaggedTemplateExpression: {
                const raw = node.template.rawText;

                if (node.tag.getText() !== 'String.raw' || !ts.isNoSubstitutionTemplateLiteral(node.template)) unsupported(node, 'a tagged template');
                if (raw.includes('"') || raw.endsWith('\\')) unsupported(node, 'a raw string Python cannot write');
                return [`r"${raw}"`, PRIMARY];
            }
            case k.ObjectLiteralExpression:
                // In a t-string's field, Brython's tokenizer refuses a dict
                // of a name on one line, `{ {"a": x} }`, True and None
                // names too, which brython#3302 mends: one entry a line.
                if (cx.inField && node.properties.some((one) => !ts.isPropertyAssignment(one) || !written(one.initializer))) {
                    const lines = node.properties.map((one) => `${pad(cx.level + 1)}${entry(one, { ...inner, level: cx.level + 1 })},`);

                    return [`{\n${lines.join('\n')}\n${pad(cx.level)}}`, PRIMARY];
                }
                return [`{${node.properties.map((one) => entry(one, inner)).join(', ')}}`, PRIMARY];
            case k.ArrayLiteralExpression:
                return array(node, inner);
            case k.ArrowFunction:
            case k.FunctionExpression:
                return [callable(node, inner, 'callback'), PRIMARY];
            case k.JsxElement:
            case k.JsxSelfClosingElement:
            case k.JsxFragment:
                return [nested(node, inner), PRIMARY];
            default:
                return unsupported(node, ts.SyntaxKind[node.kind]);
        }
    };

    const expr = (node, cx, need_ = WHOLE) => {
        const [text, level] = emit(node, cx);

        return level < need_ ? `(${text})` : text;
    };

    // `a?.b.c`: the chain written whole, and what it reads guarded first,
    // where TypeScript says it can be missing.
    const chain = (node, cx) => {
        const guards = [];

        for (let link = node; link && link.flags & ts.NodeFlags.OptionalChain; link = link.expression) {
            // A dict's `.get()` can hand back None where TypeScript's index says not.
            const read = unwrap(link.expression);
            const missing = nullable(link.expression) || (ts.isElementAccessExpression(read) && isDict(read.expression));

            if (link.questionDotToken && missing) guards.unshift(truth(link.expression, { ...cx, inChain: true }, AND + 1));
            if (!(ts.isPropertyAccessExpression(link) || ts.isElementAccessExpression(link) || ts.isCallExpression(link) || ts.isNonNullExpression(link))) break;
        }

        return [expr(node, { ...cx, inChain: true }, OR), guards];
    };

    const property = (node, cx, role) => {
        const object = node.expression;
        const field = node.name.text;

        if (ts.isIdentifier(object) && object.text === reactNamespace) {
            if (!REACT_VALUES.has(field)) unsupported(node, "React's own API");
            return [reactValue(field), PRIMARY];
        }
        if (field === 'length' && role === 'read' && sized(object)) return [`len(${expr(object, { ...cx, inChain: cx.inChain }, WHOLE)})`, PRIMARY];
        // The DOM's own, past what Brython's DOMNode makes of it.
        if (DOMNODE_PROPERTIES.has(field) && domElement(object)) {
            if (role === 'write') unsupported(node, "a write of a DOM property Brython's DOMNode takes over, other than a statement's");
            need('browser', 'window');
            return [`window.Reflect.get(${expr(object, cx)}, ${string(field)})`, PRIMARY];
        }

        const base = expr(object, { ...cx, fallback: null }, PRIMARY);

        if (!imported.has(object.getText()) && isDict(object)) {
            if (role !== 'read' || !optional(object, field)) return [`${base}[${string(field)}]`, PRIMARY];
            return [`${base}.get(${string(field)}${cx.fallback ? `, ${cx.fallback}` : ''})`, PRIMARY];
        }
        // What a JavaScript object may not have, read as None where it has not.
        if (role === 'read' && optional(object, field) && packaged(checker.getNonNullableType(typeOf(object)))) {
            return [`getattr(${base}, ${string(field)}, ${cx.fallback ?? 'None'})`, PRIMARY];
        }
        // `range.from`, an attribute Python's syntax cannot name.
        if (KEYWORDS.has(field)) {
            if (role === 'write') unsupported(node, 'a write to an attribute named as a Python keyword');
            return [`getattr(${base}, ${string(field)})`, PRIMARY];
        }
        return [`${base}.${field}`, PRIMARY];
    };

    const element = (node, cx, role) => {
        const object = node.expression;
        const base = expr(object, cx, PRIMARY);
        const at = unwrap(node.argumentExpression);
        const dict = isDict(object);
        // A key of an object is a string, `plan[0]` its "0".
        const index = !dict || !numeric(at) ? expr(at, { ...cx, inChain: false }) : ts.isNumericLiteral(at) ? string(String(Number(at.text))) : `str(${expr(at, { ...cx, inChain: false })})`;

        if (role === 'read' && dict) return [`${base}.get(${index})`, PRIMARY];
        return [`${base}[${index}]`, PRIMARY];
    };

    // A key of a dict: a name or a string its str, a number JavaScript's text of
    // it, and a computed one, `[tab]`, its value.
    const key = (one, cx) => {
        if (ts.isIdentifier(one) || ts.isStringLiteral(one)) return string(one.text);
        if (ts.isNumericLiteral(one)) return string(String(Number(one.text)));
        if (ts.isComputedPropertyName(one) && cx) return numeric(one.expression) ? `str(${expr(one.expression, cx)})` : expr(one.expression, cx);
        return unsupported(one, 'a computed key');
    };

    const owner = (dict) => {
        const id = dict.properties.find((one) => ts.isPropertyAssignment(one) && one.name.getText() === 'id' && ts.isStringLiteral(one.initializer));
        const call = ts.isCallExpression(dict.parent) ? dict.parent : null;
        const before = call && call.arguments.indexOf(dict) > 0 ? call.arguments[call.arguments.indexOf(dict) - 1] : null;
        const text = id ? id.initializer.text : before && ts.isStringLiteral(before) ? before.text : '';

        return /^[a-z]\w*$/i.test(text) ? `${spell(text)}_` : '';
    };

    const entry = (one, cx) => {
        if (ts.isShorthandPropertyAssignment(one)) return `${string(one.name.text)}: ${name(one.name, cx)}`;
        if (ts.isPropertyAssignment(one)) {
            // A function of a dict is named after its key: `Root`, a component
            // a library renders with; and after what the dict is of where a
            // string names it, its `id` or the argument before it, a table's
            // column: `target_cell`.
            const named = ts.isIdentifier(one.name) ? (/^[a-z]/.test(one.name.text) ? owner(one.parent) : '') + one.name.text : null;
            const at = isFunction(one.initializer) && named ? { ...cx, hoistAs: named } : cx;

            return `${key(one.name, cx)}: ${expr(one.initializer, at)}`;
        }
        if (ts.isSpreadAssignment(one)) return `**${spreadable(one.expression, cx)}`;
        // `onReorder(e) { … }`, a method of the dict: a def named after its key.
        if (ts.isMethodDeclaration(one) && ts.isIdentifier(one.name)) {
            return `${key(one.name)}: ${callable(one, { ...cx, hoistAs: snake(one.name.text) }, snake(one.name.text), true)}`;
        }
        return unsupported(one, 'an object member');
    };

    // What `...x` spreads: nothing where x is missing, as JavaScript's does.
    const spreadable = (node, cx) => (nullable(node) ? `(${expr(node, cx, OR)} or {})` : expr(node, cx, PRIMARY));

    const array = (node, cx) => {
        const items = node.elements;

        // `[...iterable]`, a list of what it holds.
        if (items.length === 1 && ts.isSpreadElement(items[0])) return [`list(${expr(items[0].expression, cx)})`, PRIMARY];
        return [`[${items.map((one) => (ts.isSpreadElement(one) ? `*${expr(one.expression, cx, PRIMARY)}` : expr(one, cx))).join(', ')}]`, PRIMARY];
    };

    const prefix = (node, cx) => {
        const operand = unwrap(node.operand);

        if (node.operator === k.ExclamationToken) {
            // `!x.length`: an empty list or text is false in Python.
            if ((ts.isPropertyAccessExpression(operand) && operand.name.text === 'length' && sized(operand.expression))) {
                return [`not ${expr(operand.expression, { ...cx, inChain: true }, NOT)}`, NOT];
            }
            if (ts.isPrefixUnaryExpression(operand) && operand.operator === k.ExclamationToken) {
                const value = unwrap(operand.operand);

                return emptiable(value) ? there(expr(value, cx, COMPARE + 1), value) : [`bool(${truth(value, cx)})`, PRIMARY];
            }
            if (emptiable(operand)) return there(expr(operand, cx, COMPARE + 1), operand, true);
            return [`not ${truth(node.operand, cx, NOT)}`, NOT];
        }
        if (node.operator === k.MinusToken) return [`-${expr(node.operand, cx, UNARY)}`, UNARY];
        if (counted(node)) return counter(node, cx);
        return unsupported(node, 'an operator');
    };
    const counted = (node) => (ts.isPostfixUnaryExpression(node) || ts.isPrefixUnaryExpression(node)) && [k.PlusPlusToken, k.MinusMinusToken].includes(node.operator);
    // `nextId++` where its value is read: Python's morse, which the function
    // that holds it declares global or nonlocal; the value before it for the
    // postfix, after it for the prefix.
    const counter = (node, cx) => {
        const target_ = expr(unwrap(node.operand), cx, PRIMARY);

        if (!ts.isIdentifier(unwrap(node.operand)) || !/^\w+$/.test(target_)) unsupported(node, 'a count of what is not a name, read where it stands');

        const [sign, back] = node.operator === k.PlusPlusToken ? ['+', '-'] : ['-', '+'];
        const walrus = `(${target_} := ${target_} ${sign} 1)`;

        return ts.isPostfixUnaryExpression(node) ? [`${walrus} ${back} 1`, ADD] : [walrus, PRIMARY];
    };

    const binary = (node, cx) => {
        const operator = node.operatorToken.kind;
        const left = unwrap(node.left);
        const right = unwrap(node.right);

        if (ASSIGNMENTS[operator]) unsupported(node, 'an assignment inside an expression');

        // `a ?? b ?? c` of what reading twice changes nothing: past None and
        // NULL both, JavaScript's undefined and null.
        if (operator === k.QuestionQuestionToken) {
            need('javascript', 'NULL');
            const operands = coalesced(node);

            // `Array.from(value)[0] ?? "90d"`: what it reads once, a name the
            // line before the statement binds, where no function stands between;
            // bound where it is read where JavaScript may not read it.
            if (!operands.slice(0, -1).every(pure)) {
                let inside = false;

                for (let up = node.parent; up && up !== cx.statement; up = up.parent) inside ||= ts.isFunctionLike(up);
                if (operands.length !== 2 || !cx.hoists || inside) unsupported(node, 'a ?? of an expression');

                const [left, right] = operands;
                const local = fresh(ts.isElementAccessExpression(unwrap(left)) && unwrap(left).argumentExpression.getText() === '0' ? 'first' : 'value', cx);

                if (lazy(node, cx.statement)) return [`${local} if (${local} := ${expr(left, cx)}) not in (None, NULL) else ${expr(right, cx, CONDITIONAL)}`, CONDITIONAL];
                cx.hoists.push(Object.assign([`${pad(cx.statementLevel)}${local} = ${expr(left, cx)}`], { tight: true }));
                return [`${local} if ${local} not in (None, NULL) else ${expr(right, cx, CONDITIONAL)}`, CONDITIONAL];
            }

            const text = operands
                .slice(0, -1)
                .reduceRight(
                    (rest, one) => `${expr(one, cx, OR)} if ${expr(one, cx, COMPARE + 1)} not in (None, NULL) else ${rest}`,
                    expr(operands.at(-1), cx, CONDITIONAL)
                );

            return [text, CONDITIONAL];
        }

        const equality = [k.EqualsEqualsEqualsToken, k.ExclamationEqualsEqualsToken, k.EqualsEqualsToken, k.ExclamationEqualsToken].includes(operator);
        const negated = operator === k.ExclamationEqualsEqualsToken || operator === k.ExclamationEqualsToken;
        const loose = operator === k.EqualsEqualsToken || operator === k.ExclamationEqualsToken;

        if (equality) {
            // `typeof x === "string"`, Python's own tests.
            const [test, other] = ts.isTypeOfExpression(left) ? [left, right] : ts.isTypeOfExpression(right) ? [right, left] : [];

            if (test && ts.isStringLiteral(other)) {
                const value = expr(test.expression, cx, PRIMARY);
                const word = other.text === 'function' ? `callable(${value})` : other.text === 'undefined' ? null : TYPEOF[other.text] ? `isinstance(${expr(test.expression, cx)}, ${TYPEOF[other.text]})` : unsupported(node, 'a typeof');

                if (word === null) return [`${expr(test.expression, cx, COMPARE + 1)} is ${negated ? 'not ' : ''}None`, COMPARE];
                return negated ? [`not ${word}`, NOT] : [word, PRIMARY];
            }

            // null is javascript.NULL, undefined None.
            const [nil, value] = right.kind === k.NullKeyword ? [right, left] : left.kind === k.NullKeyword ? [left, right] : ts.isIdentifier(right) && right.text === 'undefined' ? [right, left] : ts.isIdentifier(left) && left.text === 'undefined' ? [left, right] : [];

            if (nil) {
                const subject = expr(value, cx, COMPARE + 1);

                if (loose) {
                    need('javascript', 'NULL');
                    return [`${subject} ${negated ? 'not in' : 'in'} (None, NULL)`, COMPARE];
                }
                if (nil.kind === k.NullKeyword) need('javascript', 'NULL');
                return [`${subject} is ${negated ? 'not ' : ''}${nil.kind === k.NullKeyword ? 'NULL' : 'None'}`, COMPARE];
            }
            // Two lists or dicts, the same object or not.
            if (container(left) && container(right)) return [`${expr(left, cx, COMPARE + 1)} is ${negated ? 'not ' : ''}${expr(right, cx, COMPARE + 1)}`, COMPARE];
        }

        // `"Todo " + (i + 1)`, a string and what JavaScript writes as one: a
        // boolean `true`, not `True`.
        if (operator === k.PlusToken && textual(node)) return [`${asText(node.left, cx, ADD)} + ${asText(node.right, cx, ADD + 1)}`, ADD];

        const [word, level] = BINARY[operator] ?? unsupported(node, 'an operator');

        // `values || ["fallback"]`, `items && items[0]`: past a list, a dict or
        // a set, which JavaScript holds true empty, by whether it is there,
        // read once; `a && b && c` as `a && (b && c)`, the same.
        if (operator === k.AmpersandAmpersandToken || operator === k.BarBarToken) {
            const operands = (one) => (ts.isBinaryExpression(unwrap(one)) && unwrap(one).operatorToken.kind === operator ? [...operands(unwrap(one).left), ...operands(unwrap(one).right)] : [unwrap(one)]);
            const logical = ([left, ...rest]) => {
                if (!rest.length) return emit(left, cx);

                const [text, at] = logical(rest);

                if (!emptiable(left)) return [`${expr(left, cx, level)} ${word} ${at < level ? `(${text})` : text}`, level];
                if (!pure(left) && !cx.taken) unsupported(left, 'a list, a dict or a set a call hands back, tested');

                const local = pure(left) ? null : fresh('value', cx);
                const [test] = there(local ? `(${local} := ${expr(left, cx)})` : expr(left, cx, COMPARE + 1), left);
                const [then, otherwise] =
                    operator === k.BarBarToken ? [local ?? expr(left, cx, OR), at < CONDITIONAL ? `(${text})` : text] : [at < OR ? `(${text})` : text, local ?? expr(left, cx, CONDITIONAL)];

                return [`${then} if ${test} else ${otherwise}`, CONDITIONAL];
            };
            const all = operands(node);

            if (all.slice(0, -1).some(emptiable)) return logical(all);
        }

        return [`${expr(node.left, cx, level === COMPARE ? level + 1 : level)} ${word} ${expr(node.right, cx, level + 1)}`, level];
    };

    // A value no one reads: a statement's, or what a callback of forEach hands
    // back.
    const discarded = (node) => {
        let at = node;

        while (ts.isParenthesizedExpression(at.parent)) at = at.parent;
        if (ts.isExpressionStatement(at.parent)) return true;

        const fn = at.parent;
        const call = fn && isFunction(fn) && fn.body === at ? fn.parent : null;

        return Boolean(call) && ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'forEach';
    };

    // The operands of `a ?? b ?? c`, in order.
    const coalesced = (node) => {
        const operands = [];
        const chained = (one) => ts.isBinaryExpression(unwrap(one)) && unwrap(one).operatorToken.kind === k.QuestionQuestionToken;

        for (let one = node; chained(one); one = unwrap(one).left) {
            operands.unshift(unwrap(one).right);
            if (!chained(unwrap(one).left)) operands.unshift(unwrap(one).left);
        }
        return operands;
    };

    // What a lambda cannot hold: a `??` of what reading twice would run twice,
    // which takes a line of its own before it, and so a def.
    // A lambda's morse binds a name of the lambda's own: a count is a def's.
    const needsLine = (node) =>
        (ts.isBinaryExpression(node) && node.operatorToken.kind === k.QuestionQuestionToken && !coalesced(node).slice(0, -1).every(pure)) ||
        counted(node) ||
        (!ts.isFunctionLike(node) && Boolean(ts.forEachChild(node, needsLine)));

    // A name, or a member of one, which reading twice changes nothing.
    const pure = (node) => {
        const one = unwrap(node);

        if (ts.isIdentifier(one)) return true;
        if (ts.isPropertyAccessExpression(one)) return pure(one.expression);
        if (ts.isElementAccessExpression(one)) return pure(one.expression) && (ts.isIdentifier(unwrap(one.argumentExpression)) || ts.isLiteralExpression(unwrap(one.argumentExpression)));
        return false;
    };
    // What evaluating changes nothing: no call, no write, a function's body
    // aside, which runs when it is called. Two such values read in either order
    // read the same, as JavaScript's order, the receiver before the argument.
    const still = (node) => {
        const one = unwrap(node);

        if (isFunction(one)) return true;
        if (ts.isCallExpression(one) || ts.isNewExpression(one) || ts.isTaggedTemplateExpression(one) || ts.isAwaitExpression(one) || ts.isYieldExpression(one) || ts.isDeleteExpression(one)) return false;
        if ((ts.isPrefixUnaryExpression(one) || ts.isPostfixUnaryExpression(one)) && [k.PlusPlusToken, k.MinusMinusToken].includes(one.operator)) return false;
        if (ts.isBinaryExpression(one) && one.operatorToken.kind >= k.FirstAssignment && one.operatorToken.kind <= k.LastAssignment) return false;
        return !ts.forEachChild(one, (child) => !still(child));
    };
    const ordered = (first, second) => still(first) || still(second);

    // Whether JavaScript may skip a node when its statement runs, or read it
    // again: a branch, what `&&`, `||`, `??` and `?.` may skip, an else if's
    // test, a switch's case, a loop's test and step.
    const lazy = (node, statement) => {
        for (let child = node, up = node.parent; up && child !== statement; child = up, up = up.parent) {
            if (ts.isConditionalExpression(up) && child !== up.condition) return true;
            if (ts.isBinaryExpression(up) && child === up.right && [k.AmpersandAmpersandToken, k.BarBarToken, k.QuestionQuestionToken].includes(up.operatorToken.kind)) return true;
            if (ts.isOptionalChain(up) && child !== up.expression) return true;
            if (ts.isIfStatement(up) && child === up.elseStatement) return true;
            if (ts.isCaseClause(up) || ts.isWhileStatement(up) || ts.isDoStatement(up) || (ts.isForStatement(up) && child !== up.initializer)) return true;
        }
        return false;
    };

    // Whether statements may change what a value reads: a name or the list
    // whose length it reads, written, counted, pushed onto or taken off,
    // or handed to a call, which may do so.
    const changedIn = (statements, value) => {
        const read = new Set();
        const gather = (one) => {
            if (ts.isIdentifier(one)) read.add(one.text);
            if (ts.isPropertyAccessExpression(one) && one.name.text === 'length') read.add(unwrap(one.expression).getText());
            ts.forEachChild(one, gather);
        };
        const reads = (one) => read.has(unwrap(one).getText());
        const changes = (one) =>
            (ts.isBinaryExpression(one) && ASSIGNMENTS[one.operatorToken.kind] && (reads(one.left) || (ts.isPropertyAccessExpression(unwrap(one.left)) && reads(unwrap(one.left).expression)))) ||
            ((ts.isPostfixUnaryExpression(one) || ts.isPrefixUnaryExpression(one)) && [k.PlusPlusToken, k.MinusMinusToken].includes(one.operator) && reads(one.operand)) ||
            (ts.isCallExpression(one) && ts.isPropertyAccessExpression(one.expression) && LIST_CHANGES.has(one.expression.name.text) && reads(one.expression.expression)) ||
            (ts.isCallExpression(one) && one.arguments.some(reads)) ||
            Boolean(ts.forEachChild(one, changes));

        gather(unwrap(value));
        return changes(statements);
    };

    const construct = (node, cx) => {
        const callee = node.expression.getText();

        if (callee === 'Map' && node.arguments?.length === 1) {
            // `new Map(xs.map((x) => [key, value]))`, a dict of them.
            const pairs = unwrap(node.arguments[0]);

            if (ts.isCallExpression(pairs) && ts.isPropertyAccessExpression(pairs.expression) && pairs.expression.name.text === 'map') {
                const fn = unwrap(pairs.arguments[0]);
                const body = fn && ts.isArrowFunction(fn) && unwrap(fn.body);

                if (body && ts.isArrayLiteralExpression(body) && body.elements.length === 2) {
                    const loop = comprehension(pairs.expression.expression, fn, cx);

                    return [`{${expr(body.elements[0], loop.cx)}: ${expr(body.elements[1], loop.cx)} ${loop.text}}`, PRIMARY];
                }
            }
        }
        // A class of the project's own, a Python class: called.
        const made = aliased(node.expression)?.valueDeclaration;

        if (made && ts.isClassDeclaration(made) && ownFile(made)) return [`${expr(node.expression, cx, PRIMARY)}(${(node.arguments ?? []).map((one) => expr(one, cx)).join(', ')})`, PRIMARY];
        return [`${expr(node.expression, cx, PRIMARY)}.new(${(node.arguments ?? []).map((one) => expr(one, cx)).join(', ')})`, PRIMARY];
    };

    // `for x in xs`, or `for i, x in enumerate(xs)`, of a callback's own names.
    const comprehension = (iterable, fn, cx) => comprehensionOver(expr(iterable, cx, PRIMARY), fn, cx);

    const comprehensionOver = (source, fn, cx) => {
        const scope = new Set(cx.scope);
        const aliases = new Map(cx.aliases);
        const targets = fn.parameters.map((one) => (ts.isObjectBindingPattern(one.name) ? item(one, scope, aliases) : target(one.name, scope)));
        const each = targets[0]?.includes(',') ? `(${targets[0]})` : targets[0];
        const text = targets.length > 1 ? `for ${targets[1]}, ${each} in enumerate(${source})` : `for ${targets[0] ?? '_'} in ${source}`;

        return { text, cx: { ...cx, scope, aliases, inChain: false } };
    };

    // `({ id }) => id`: the item, each name it destructures read off it where
    // it is named.
    const item = (parameter, scope, aliases) => {
        let local = 'item';

        for (let n = 2; scope.has(local); n += 1) local = `item_${n}`;
        scope.add(local);
        for (const one of parameter.name.elements) {
            if (one.dotDotDotToken || one.initializer || !ts.isIdentifier(one.name)) unsupported(one, 'a destructured item');

            const prop = (one.propertyName ?? one.name).getText();

            aliases.set(one.name.text, isDict(parameter) ? `${local}[${string(prop)}]` : `${local}.${prop}`);
        }
        return local;
    };

    // A name, or the names a list is unpacked into: its first ones, the rest
    // left as JavaScript leaves it, unless it is a tuple of as many.
    const target = (binding, scope) => {
        if (ts.isIdentifier(binding)) {
            scope.add(binding.text);
            return snake(binding.text);
        }
        if (ts.isArrayBindingPattern(binding)) {
            const names = binding.elements.map((one) => (ts.isOmittedExpression(one) ? '_' : `${one.dotDotDotToken ? '*' : ''}${target(one.name, scope)}`));
            const unpacked = checker.getTypeAtLocation(binding);
            const exact = checker.isTupleType(unpacked) && checker.getTypeArguments(unpacked).length === names.length;

            if (!exact && !binding.elements.some((one) => !ts.isOmittedExpression(one) && one.dotDotDotToken)) names.push('*_');
            return names.join(', ');
        }
        return unsupported(binding, 'a destructured parameter');
    };

    const call = (node, cx) => {
        const callee = unwrap(node.expression);
        const args = node.arguments;
        const inner = { ...cx, inChain: false };
        const hook = reactName(callee);

        if (hook) {
            if (!HOOKS[hook]) unsupported(node, "React's own API");
            hooks.add(HOOKS[hook]);
            return [`${HOOKS[hook]}(${hookArguments(hook, args, inner).join(', ')})`, PRIMARY];
        }

        if (isVariantCall(node) && args.length === 1 && ts.isObjectLiteralExpression(args[0])) {
            // A variant named as a Python keyword, `in`, handed in a dict.
            const keyword = (key, value) => (KEYWORDS.has(key) ? `**{${string(key)}: ${value}}` : `${key}=${value}`);
            const keywords = args[0].properties.map((one) => {
                if (ts.isShorthandPropertyAssignment(one)) return keyword(one.name.text, name(one.name, inner));
                if (ts.isPropertyAssignment(one) && ts.isIdentifier(one.name)) return keyword(one.name.text, expr(one.initializer, inner));
                // React Aria's render props, `{ ...renderProps, showWeekNumber }`:
                // keywords take a dict, not the object JavaScript made.
                if (ts.isSpreadAssignment(one)) {
                    const made = inPackage(checker.getNonNullableType(typeOf(one.expression))) && !copied(one.expression);

                    return made ? `**dict(${expr(one.expression, inner)})` : `**${expr(one.expression, inner, PRIMARY)}`;
                }
                return unsupported(one, 'a variant');
            });

            return [`${expr(callee, cx, PRIMARY)}(${keywords.join(', ')})`, PRIMARY];
        }

        if (ts.isIdentifier(callee) && callee.text === 'cva') {
            const parts = [expr(args[0], inner), ...cvaFields(args[1]).map((one) => (one ? expr(one, inner) : 'None'))];

            while (parts.at(-1) === 'None') parts.pop();
            return [`cva(${parts.join(', ')})`, PRIMARY];
        }

        const text = callee.getText();

        if (text === 'Array.isArray') return [`isinstance(${expr(args[0], inner)}, list)`, PRIMARY];
        if (text === 'String') return [asText(args[0], inner, PRIMARY), PRIMARY];
        // JavaScript's own Number(), 0 of "" and NaN of "abc" where float()
        // raises, 12 of "12" where it makes 12.0.
        if (text === 'Number' && args.length === 1) {
            need('browser', 'window');
            return [`window.Number(${expr(args[0], inner)})`, PRIMARY];
        }
        if (text === 'Array.from' && args.length === 1 && !ts.isObjectLiteralExpression(unwrap(args[0]))) return [`list(${expr(args[0], inner)})`, PRIMARY];
        // An object whose keys may be an array's indices, in the order
        // JavaScript lists them, jsx2py.py's keys(), values() and entries().
        if (['Object.keys', 'Object.values', 'Object.entries'].includes(text) && indexKeyed(args[0])) {
            const name = text.slice('Object.'.length);

            helper(name);
            return [`${name}(${expr(args[0], inner)})`, PRIMARY];
        }
        // `Object.entries(item)`, a list of its pairs, as JavaScript's array of
        // them, which a later change of the dict leaves as it was; walked at
        // once by a loop or a comprehension, the dict's items.
        if (text === 'Object.entries') {
            let at = node;

            while (ts.isParenthesizedExpression(at.parent)) at = at.parent;

            const up = at.parent;
            const walked = (ts.isForOfStatement(up) && up.expression === at) || (ts.isPropertyAccessExpression(up) && WALKING_METHODS.has(up.name.text) && ts.isCallExpression(up.parent));

            return [walked ? `${expr(args[0], inner, PRIMARY)}.items()` : `list(${expr(args[0], inner, PRIMARY)}.items())`, PRIMARY];
        }
        if (text === 'Object.keys') return [`list(${expr(args[0], inner)})`, PRIMARY];
        if (text === 'Object.values') return [`list(${expr(args[0], inner, PRIMARY)}.values())`, PRIMARY];
        if (text === 'Object.fromEntries') return [`dict(${expr(args[0], inner)})`, PRIMARY];
        if (text === 'Array.from' && args.length === 2 && ts.isObjectLiteralExpression(unwrap(args[0]))) {
            // `Array.from({ length: n }, (_, i) => ...)`, a list over range(n).
            const length = unwrap(args[0]).properties.find((one) => one.name?.text === 'length');
            const fn = unwrap(args[1]);
            const scope = new Set(cx.scope);
            const index = fn.parameters[1] ? target(fn.parameters[1].name, scope) : '_';

            return [`[${expr(fn.body, { ...inner, scope })} for ${index} in range(${expr(length.initializer, inner)})]`, PRIMARY];
        }

        if (ts.isPropertyAccessExpression(callee)) {
            const method = callee.name.text;
            const object = callee.expression;

            if (method === 'map' && isFunction(args[0]) && sized(object)) return [mapped(object, unwrap(args[0]), inner), PRIMARY];
            if (method === 'filter' && isFunction(args[0])) return [filtered(object, unwrap(args[0]), inner), PRIMARY];

            const onText = textual(object);
            const list = sized(object) && !onText;
            const own = expr(object, inner, PRIMARY);

            // A list's searches, as Python's builtins and a generator write
            // them, None or -1 where JavaScript's find nothing.
            if (list && ['find', 'findIndex', 'some', 'every'].includes(method) && isFunction(args[0])) {
                const fn = unwrap(args[0]);
                const scope = new Set(inner.scope);
                const item = fn.parameters[0] ? target(fn.parameters[0].name, scope) : '_';
                const each = item.includes(',') ? `(${item})` : item;
                const index = fn.parameters[1] ? target(fn.parameters[1].name, scope) : method === 'findIndex' ? (scope.has('at') ? 'index' : 'at') : null;
                const over = index ? `for ${index}, ${each} in enumerate(${expr(object, inner)})` : `for ${each} in ${expr(object, inner)}`;
                const test = truth(body(fn) ?? unsupported(fn, `a ${method} of statements`), { ...inner, scope }, OR);

                if (method === 'find') return [`next((${each} ${over} if ${test}), None)`, PRIMARY];
                if (method === 'findIndex') return [`next((${index} ${over} if ${test}), -1)`, PRIMARY];
                return [`${method === 'some' ? 'any' : 'all'}(${test} ${over})`, PRIMARY];
            }
            // A number written, `1.9`, `-1`, `NaN`, as JavaScript reads it, or
            // null; and a place as JavaScript's methods read it, its
            // ToIntegerOrInfinity: a number written cut toward 0 as it is
            // translated, any other value by jsx2py.py's to_integer().
            const written = (one) => {
                const at = unwrap(one);

                if (ts.isNumericLiteral(at)) return Number(at.text);
                if (ts.isPrefixUnaryExpression(at) && at.operator === k.MinusToken && ts.isNumericLiteral(unwrap(at.operand))) return -Number(unwrap(at.operand).text);
                return ts.isIdentifier(at) && (at.text === 'NaN' || at.text === 'Infinity') ? Number(at.text) : null;
            };
            const counted = (one) => (Number.isNaN(written(one)) ? 0 : Number.isFinite(written(one)) ? Math.trunc(written(one)) || 0 : null);
            const place = (one) => {
                if (counted(one) !== null) return String(counted(one));
                helper('to_integer');
                return `to_integer(${expr(one, inner)})`;
            };
            const helped = (name) => {
                helper(name);
                return [`${name}(${[object, ...args].map((one) => expr(one, inner)).join(', ')})`, PRIMARY];
            };

            // JavaScript reads the receiver before what it looks for, where
            // Python's `in` reads its left first: of two that both run code, a
            // search that reads them in JavaScript's order; from a place
            // written, the text past it, `includes("pear", 1)`, from any
            // other, jsx2py.py's index_of().
            if (method === 'includes' && args.length <= 2 && sized(object) && onText) {
                const from = args[1] ? counted(args[1]) : 0;

                if (from === null || (args[1] && !ordered(object, args[0]))) return [`${helped('index_of')[0]} != -1`, COMPARE];
                if (ordered(object, args[0])) return [`${expr(args[0], inner, COMPARE + 1)} in ${from > 0 ? `${own}[${from}:]` : expr(object, inner, COMPARE + 1)}`, COMPARE];
                return [`${own}.find(${expr(args[0], inner)}) != -1`, COMPARE];
            }
            // A list or a dict looked for in a list, by identity, as includes()
            // finds an object; a list searched from a place.
            if (method === 'includes' && args.length <= 2 && sized(object) && (container(args[0]) || args[1] || !ordered(object, args[0]))) {
                helper('index_of');
                return [`index_of(${[object, ...args].map((one) => expr(one, inner)).join(', ')}) != -1`, COMPARE];
            }
            if (method === 'includes' && args.length === 1 && sized(object)) return [`${expr(args[0], inner, COMPARE + 1)} in ${expr(object, inner, COMPARE + 1)}`, COMPARE];
            if (method === 'lastIndexOf' && args.length <= 2 && list) {
                helper('last_index_of');
                return [`last_index_of(${[object, ...args].map((one) => expr(one, inner)).join(', ')})`, PRIMARY];
            }
            // A list grows by append() or extend(), which hand back None where
            // push() hands back its length: a statement of its own.
            if (method === 'push' && list) {
                if (!discarded(node)) unsupported(node, 'the length push() hands back');
                return [args.length === 1 ? `${own}.append(${expr(args[0], inner)})` : `${own}.extend([${args.map((one) => expr(one, inner)).join(', ')}])`, PRIMARY];
            }
            // A str's methods under Python's names: a pad of one character, a
            // replace() of a string its first occurrence alone, as JavaScript's.
            if (onText) {
                const pad = args[1] === undefined || (ts.isStringLiteral(args[1]) && [...args[1].text].length === 1);
                const plain = {
                    __proto__: null,
                    trim: 'strip',
                    trimStart: 'lstrip',
                    trimLeft: 'lstrip',
                    trimEnd: 'rstrip',
                    trimRight: 'rstrip',
                    toLowerCase: 'lower',
                    toLocaleLowerCase: 'lower',
                    toUpperCase: 'upper',
                    toLocaleUpperCase: 'upper'
                };
                if (plain[method] && args.length === 0) return [`${own}.${plain[method]}()`, PRIMARY];
                if (method === 'valueOf' && args.length === 0) return [expr(object, inner), PRIMARY];
                // `name.charAt(0)`, the one character there, or "" past either
                // end: at a place written at 0 or past it a slice, jsx2py.py's
                // char_at() at any other; a code, NaN or undefined past either
                // end, jsx2py.py's char_code_at() and code_point_at().
                if (method === 'charAt' && args.length <= 1) {
                    const at = args[0] ? counted(args[0]) : 0;

                    return at !== null && at >= 0 ? [`${own}[${at || ''}:${at + 1}]`, PRIMARY] : helped('char_at');
                }
                if (method === 'charCodeAt' && args.length <= 1) return helped('char_code_at');
                if (method === 'codePointAt' && args.length <= 1) return helped('code_point_at');
                if (method === 'concat') {
                    const text = (one) => asText(one, inner, ADD + 1);

                    return [[expr(object, inner, ADD), ...args.map(text)].join(' + '), ADD];
                }
                if (method === 'lastIndexOf' && args.length === 1) return [`${own}.rfind(${expr(args[0], inner)})`, PRIMARY];
                // `s.lastIndexOf(text, at)`, the last place at `at` or before
                // it: jsx2py.py's last_index_of(), as of a list.
                if (method === 'lastIndexOf' && args.length === 2) return helped('last_index_of');
                // `s.substring(a, b)`, where JavaScript reads a negative as 0,
                // and its two bounds in either order: places written put in
                // order, jsx2py.py's substring() where either is not.
                if (method === 'substring' && args.length >= 1 && args.length <= 2) {
                    const [start, end] = args.map(counted);

                    if (start === null || (args[1] && end === null)) return helped('substring');

                    const [low, high] = args[1] ? [Math.max(Math.min(start, end), 0), Math.max(start, end, 0)] : [Math.max(start, 0), ''];

                    return [`${own}[${low || ''}:${high}]`, PRIMARY];
                }
                // `s.substr(a, n)`: places written at 0 or past it a slice,
                // jsx2py.py's substr() for any other.
                if (method === 'substr' && args.length >= 1 && args.length <= 2) {
                    const [start, length] = args.map(counted);

                    if (start === null || start < 0 || (args[1] && length === null)) return helped('substr');
                    return [`${own}[${start || ''}:${args[1] ? start + Math.max(length, 0) : ''}]`, PRIMARY];
                }
                // `s.split(",")` as Python's, `s.split("")` its characters, and
                // `s.split()` the string alone, as JavaScript splits them.
                if (method === 'split' && args.length <= 2 && !(args[0] && ts.isRegularExpressionLiteral(args[0]))) {
                    if (!args.length) return [`[${expr(object, inner)}]`, PRIMARY];

                    const whole = ts.isStringLiteral(args[0]) && args[0].text === '' ? `list(${expr(object, inner)})` : `${own}.split(${expr(args[0], inner)})`;

                    return [args[1] ? `${whole}[:${expr(args[1], inner)}]` : whole, PRIMARY];
                }
                // What Python's str has not, JavaScript's own.
                if (method === 'localeCompare' || method === 'normalize') {
                    need('browser', 'window');
                    return [`window.String.prototype.${method}.call(${[expr(object, inner), ...args.map((one) => expr(one, inner))].join(', ')})`, PRIMARY];
                }
                // From a place, read within the text, jsx2py.py's starts_with()
                // and ends_with(), whose place is where the text ends.
                if (method === 'startsWith' && args.length === 1) return [`${own}.startswith(${expr(args[0], inner)})`, PRIMARY];
                if (method === 'endsWith' && args.length === 1) return [`${own}.endswith(${expr(args[0], inner)})`, PRIMARY];
                if (method === 'startsWith' && args.length === 2) return helped('starts_with');
                if (method === 'endsWith' && args.length === 2) return helped('ends_with');
                // A length written and a pad of one character, Python's own;
                // jsx2py.py's pad_start() and pad_end() for the others.
                if ((method === 'padStart' || method === 'padEnd') && args.length >= 1 && args.length <= 2) {
                    if (!pad || counted(args[0]) === null) return helped(method === 'padStart' ? 'pad_start' : 'pad_end');
                    return [`${own}.${method === 'padStart' ? 'rjust' : 'ljust'}(${[String(counted(args[0])), ...args.slice(1).map((one) => expr(one, inner))].join(', ')})`, PRIMARY];
                }
                // A count written at 0 or past it, Python's *; jsx2py.py's
                // repeat() for any other, which raises as JavaScript does.
                if (method === 'repeat' && args.length === 1) {
                    if (counted(args[0]) === null || counted(args[0]) < 0) return helped('repeat');
                    return [`${expr(object, inner, MULTIPLY)} * ${counted(args[0])}`, MULTIPLY];
                }
                if (method === 'replaceAll' && args.length === 2 && !ts.isRegularExpressionLiteral(args[0])) return [`${own}.replace(${expr(args[0], inner)}, ${expr(args[1], inner)})`, PRIMARY];
                if (method === 'replace' && args.length === 2 && !ts.isRegularExpressionLiteral(args[0]) && !isFunction(args[1])) {
                    return [`${own}.replace(${expr(args[0], inner)}, ${expr(args[1], inner)}, 1)`, PRIMARY];
                }
            }
            // JavaScript joins what it is handed as text, null and undefined as
            // nothing, Python strs alone: a list of strs Python's own join(),
            // any other jsx2py.py's join().
            if (method === 'join' && sized(object)) {
                const item = checker.getIndexTypeOfType(checker.getNonNullableType(typeOf(object)), ts.IndexKind.Number);

                if (!item || !allOf(item, ts.TypeFlags.StringLike)) return helped('join');
                // Python reads the separator first, JavaScript the list.
                if (args[0] && !ordered(object, args[0])) unsupported(node, 'a join of a list and a separator that both run code');
                return [`${expr(args[0] ?? ts.factory.createStringLiteral(','), inner, PRIMARY)}.join(${expr(object, inner)})`, PRIMARY];
            }
            // `parts.at(-1)`, jsx2py.py's at(), None past either end, where
            // Python's index raises.
            if (method === 'at' && args.length === 1 && sized(object)) {
                helper('at');
                return [`at(${expr(object, inner)}, ${expr(args[0], inner)})`, PRIMARY];
            }
            // `n.toFixed(2)`, the digits Python's format writes.
            if (method === 'toFixed' && args.length <= 1 && numeric(object)) return [`format(${expr(object, inner)}, ${args[0] ? `f".{${expr(args[0], inner)}}f"` : '".0f"'})`, PRIMARY];
            // `rows.reduce((total, row) => total + row.n, 0)`, a sum; any other,
            // jsx2py.py's reduce(), functools'.
            if (method === 'reduce' && args.length >= 1 && args.length <= 2 && isFunction(args[0]) && sized(object)) {
                const fn = unwrap(args[0]);
                const value = body(fn);

                if (args.length === 2 && fn.parameters.length === 2 && value && ts.isBinaryExpression(unwrap(value)) && unwrap(value).operatorToken.kind === k.PlusToken && unwrap(unwrap(value).left).getText() === fn.parameters[0].name.getText()) {
                    const scope = new Set(inner.scope);
                    const one = target(fn.parameters[1].name, scope);

                    return [`sum((${expr(unwrap(value).right, { ...inner, scope })} for ${one} in ${expr(object, inner)}), ${expr(args[1], inner)})`, PRIMARY];
                }
                if (fn.parameters.length > 2) unsupported(node, 'a reduce that reads its index');
                helper('reduce');
                return [`reduce(${callable(fn, { ...inner, arity: 2 }, 'combine')}, ${expr(object, inner)}${args[1] ? `, ${expr(args[1], inner)}` : ''})`, PRIMARY];
            }
            if (method === 'replace' && args.length === 2 && ts.isRegularExpressionLiteral(args[0]) && ts.isStringLiteral(args[1])) {
                const done = replaced(args[0], args[1].text);

                if (!done) unsupported(node, 'a regular expression');
                return done[0] === 'replace'
                    ? [`${expr(object, inner, PRIMARY)}.replace(${string(done[1])}, ${string(args[1].text)})`, PRIMARY]
                    : [`${expr(object, inner, PRIMARY)}.removesuffix(${string(done[1])})`, PRIMARY];
            }
            // `n.toLocaleString()`, by the reader's locale, which JavaScript's
            // own knows.
            if (method === 'toLocaleString' && numeric(object)) {
                need('browser', 'window');
                return [`window.Number.prototype.toLocaleString.call(${[expr(object, inner), ...args.map((one) => expr(one, inner))].join(', ')})`, PRIMARY];
            }
            if (method === 'toString' && args.length === 0) return [asText(object, inner, PRIMARY), PRIMARY];
            // A string's find() is -1 where it finds nothing, as indexOf is,
            // from a place written at 0 or before it; a list's index() raises:
            // jsx2py.py's index_of(), which reads what it looks for once, and a
            // text's place within it.
            if (method === 'indexOf' && args.length <= 2 && sized(object)) {
                if (onText && (!args[1] || (counted(args[1]) !== null && counted(args[1]) <= 0))) return [`${own}.find(${expr(args[0], inner)})`, PRIMARY];
                return helped('index_of');
            }
            // A slice of places as JavaScript reads them, which Python's
            // slice then counts as JavaScript does; `undefined` none.
            if (method === 'slice' && args.length <= 2 && sized(object)) {
                const bound = (one) => (ts.isIdentifier(unwrap(one)) && unwrap(one).text === 'undefined' ? '' : place(one));

                return [`${expr(object, inner, PRIMARY)}[${args.map(bound).join(':')}${args.length < 2 ? ':' : ''}]`, PRIMARY];
            }
            // Brython's DOMNode.closest() raises KeyError where the DOM's is null.
            if (method === 'closest' && args.length === 1 && domElement(object)) {
                helper('closest');
                return [`closest(${expr(object, inner)}, ${expr(args[0], inner)})`, PRIMARY];
            }
            // `input.select()`, the DOM's, which Brython's DOMNode takes for a
            // query of its own.
            if (DOMNODE_METHODS.has(method) && domElement(object)) {
                need('browser', 'window');
                return [`window.Reflect.get(${own}, ${string(method)}).call(${[own, ...args.map((one) => expr(one, inner))].join(', ')})`, PRIMARY];
            }
            // Python's sort() takes a key, not a function that compares two
            // items, which JavaScript's hands both of them.
            if (method === 'sort' && args.length === 1 && isFunction(args[0]) && sized(object)) {
                helper('sort');
                return [`sort(${expr(object, inner)}, ${callable(unwrap(args[0]), { ...inner, arity: 2 }, 'compare')})`, PRIMARY];
            }
            // A list's other changes, as JavaScript's: an empty list's pop()
            // and shift() undefined, splice() the items it takes off.
            if (list && (method === 'pop' || method === 'shift') && args.length === 0) {
                helper('pop');
                return [`pop(${expr(object, inner)}${method === 'shift' ? ', 0' : ''})`, PRIMARY];
            }
            if (list && method === 'splice' && args.length >= 1) {
                helper('splice');
                return [`splice(${[expr(object, inner), ...args.map((one) => expr(one, inner))].join(', ')})`, PRIMARY];
            }
            if (list && method === 'unshift' && args.length === 1) {
                if (!discarded(node)) unsupported(node, 'the length unshift() hands back');
                return [`${own}.insert(0, ${expr(args[0], inner)})`, PRIMARY];
            }
            if (list && method === 'reverse' && args.length === 0) {
                if (!discarded(node)) unsupported(node, 'the list reverse() hands back');
                return [`${own}.reverse()`, PRIMARY];
            }
            if (list && method === 'toReversed' && args.length === 0) return [`${own}[::-1]`, PRIMARY];
        }

        const callText = ts.isPropertyAccessExpression(callee) ? property(callee, cx, 'call')[0] : ts.isElementAccessExpression(callee) ? element(callee, cx, 'call')[0] : expr(callee, cx, PRIMARY);

        return [`${callText}(${args.map((one) => expr(one, inner)).join(', ')})`, PRIMARY];
    };

    // `xs.map(fn)`, a list comprehension: `xs.filter(f).map(g)`, one, on the
    // filtered items where the map counts them.
    const mapped = (object, fn, cx) => {
        const inner = unwrap(object);

        // `Array.from({ length: n }).map((_, i) => ...)`, over range(n).
        if (ts.isCallExpression(inner) && inner.expression.getText() === 'Array.from' && inner.arguments.length === 1 && ts.isObjectLiteralExpression(unwrap(inner.arguments[0]))) {
            const length = unwrap(inner.arguments[0]).properties.find((one) => one.name?.text === 'length');
            const scope = new Set(cx.scope);
            const index = fn.parameters[1] ? target(fn.parameters[1].name, scope) : '_';
            // `(_, i, a) =>`, the array itself, of as many Nones as undefineds.
            const whole = fn.parameters[2] ? target(fn.parameters[2].name, scope) : null;
            const size = expr(length.initializer, cx);
            const over = whole ? `for ${whole} in [[None] * ${size}] for ${index} in range(len(${whole}))` : `for ${index} in range(${size})`;

            return `[${element_(fn, { ...cx, scope, inChain: false })} ${over}]`;
        }

        if (ts.isCallExpression(inner) && ts.isPropertyAccessExpression(inner.expression) && inner.expression.name.text === 'filter' && isFunction(inner.arguments[0])) {
            const filter = unwrap(inner.arguments[0]);
            const iterable = inner.expression.expression;
            // The same item, or the map's unpacking of it, of which the
            // filter's takes the first names.
            const names = (one) => (ts.isArrayBindingPattern(one.name) ? one.name.elements.map((item) => (ts.isOmittedExpression(item) ? null : item.name.getText())) : null);
            const kept = filter.parameters.length === 1 && names(filter.parameters[0]);
            const read = fn.parameters.length === 1 && names(fn.parameters[0]);
            const same =
                fn.parameters.length === 1 &&
                filter.parameters.length === 1 &&
                (filter.parameters[0].name.getText() === fn.parameters[0].name.getText() ||
                    (kept && read && kept.length <= read.length && kept.every((one, at) => one === null || one === read[at])));

            if (same) {
                const loop = comprehension(iterable, fn, cx);

                return `[${element_(fn, loop.cx)} ${loop.text} if ${truth(test(filter), loop.cx, OR)}]`;
            }

            const loop = comprehensionOver(filtered(iterable, filter, cx, true), fn, cx);

            return `[${element_(fn, loop.cx)} ${loop.text}]`;
        }

        const loop = comprehension(object, fn, cx);

        return `[${element_(fn, loop.cx)} ${loop.text}]`;
    };

    const test = (fn) => body(fn) ?? unsupported(fn, 'a filter of statements');

    // A filter of statements keeps the items its def `keep` keeps.
    const filtered = (iterable, fn, cx, generator = false) => {
        const loop = comprehension(iterable, fn, cx);
        const params = fn.parameters[0] ? target(fn.parameters[0].name, new Set()) : '_';
        const item = params.includes(',') ? `(${params})` : params;
        const kept = body(fn) ? truth(body(fn), loop.cx, OR) : `${callable(fn, { ...cx, hoistAs: 'keep' }, 'keep', true)}(${params})`;
        const text = `${item} ${loop.text} if ${kept}`;

        return generator ? text : `[${text}]`;
    };

    // What a callback hands back: its expression, or the call of the function
    // it becomes where its body has statements.
    const body = (fn) => {
        const one = fn.body;

        if (!ts.isBlock(one)) return one;
        if (one.statements.length === 1 && ts.isReturnStatement(one.statements[0]) && one.statements[0].expression) return one.statements[0].expression;
        return null;
    };

    // A callback of statements becomes `def render_item(item, index)`, called
    // with the loop's names: a pair `[key, value]` as two parameters.
    const element_ = (fn, cx) => {
        const value = body(fn);

        if (value && !holdsHandler(value, fn) && !needsLine(value)) return expr(value, cx);

        const parameter = fn.parameters[0]?.name;
        // Named after the item, or the first name it is unpacked into.
        const first = parameter && ts.isArrayBindingPattern(parameter) ? parameter.elements.find((one) => !ts.isOmittedExpression(one))?.name : parameter;
        const outer = loopNames(fn, cx);
        const local = callable(fn, { ...cx, hoistAs: first && ts.isIdentifier(first) ? `render_${snake(first.text)}` : 'render', flatParams: true, extraParams: outer }, 'render', true);
        const args = fn.parameters.flatMap((one) =>
            ts.isArrayBindingPattern(one.name) ? one.name.elements.map((item) => (ts.isOmittedExpression(item) ? '_' : target(item.name, new Set()))) : [target(one.name, new Set())]
        );

        return `${local}(${[...args, ...outer].join(', ')})`;
    };

    // A function the item's element keeps for later, a handler or a render
    // prop, that reads the item: a Python closure reads a comprehension's names
    // when it is called, the last item's by then, so the element becomes a def,
    // whose call binds each item's own. A callback of a list's method is
    // called at once.
    const holdsHandler = (node, fn) => {
        const names = new Set();
        const bind = (binding) => (ts.isIdentifier(binding) ? names.add(binding.text) : binding.elements?.forEach((one) => !ts.isOmittedExpression(one) && bind(one.name)));
        const reads = (one) => (ts.isIdentifier(one) && names.has(one.text)) || Boolean(ts.forEachChild(one, reads));
        const immediate = (one) => ts.isCallExpression(one.parent) && ts.isPropertyAccessExpression(one.parent.expression) && CALLED_AT_ONCE.has(one.parent.expression.name.text);
        const handler = (one) => isFunction(one) && !immediate(one);
        const holds = (one) => (handler(one) && reads(one.body)) || Boolean(ts.forEachChild(one, holds));

        fn.parameters.forEach((one) => bind(one.name));
        return holds(node);
    };

    // The names of the loops around a callback that it reads: a def taken out of
    // them is handed them.
    const loopNames = (fn, cx) => {
        const bound = new Set();
        const names = (binding) => {
            if (ts.isIdentifier(binding)) bound.add(binding.text);
            else binding.elements?.forEach((one) => !ts.isOmittedExpression(one) && names(one.name));
        };

        // From the function itself, which a `return` may hand back whole: an
        // effect's cleanup is its statement's value.
        for (let up = fn; up && up !== cx.statement; up = up.parent) {
            if (up !== fn && (ts.isArrowFunction(up) || ts.isFunctionExpression(up))) up.parameters.forEach((one) => names(one.name));
        }

        const read = new Set();
        const visit = (node) => {
            if (ts.isIdentifier(node) && bound.has(node.text)) read.add(node.text);
            ts.forEachChild(node, visit);
        };

        visit(fn.body);
        return [...read].map(snake);
    };

    const hookArguments = (hook, args, cx) => {
        const [first, ...rest] = args;
        const names = { __proto__: null, useEffect: 'effect', useLayoutEffect: 'effect', useState: 'initial', useMemo: 'compute', useCallback: 'callback' };

        if (!first) return hook === 'useState' ? ['None'] : [];
        if (isFunction(first)) {
            const fn = unwrap(first);
            const lambda = hook !== 'useEffect' && hook !== 'useLayoutEffect' && body(fn);

            const effect = hook === 'useEffect' || hook === 'useLayoutEffect';

            return [lambda ? callable(fn, cx, names[hook]) : callable(fn, { ...cx, forceDef: true, effectBody: effect }, names[hook]), ...rest.map((one) => expr(one, cx))];
        }
        return args.map((one) => expr(one, cx));
    };

    const cvaFields = (options) => {
        if (options && !ts.isObjectLiteralExpression(options)) unsupported(options, "cva's options");
        return ['variants', 'defaultVariants', 'compoundVariants'].map((field) => options?.properties.find((one) => one.name?.text === field)?.initializer);
    };

    // A function as Python writes one where it stands: a lambda of an
    // expression, else a def of its own before the statement, as an `async`
    // one always is, Python having no lambda of a coroutine.
    const callable = (fn, cx, base, forceDef = false) => {
        // `() => {}`, which does nothing.
        if (ts.isBlock(fn.body) && fn.body.statements.length === 0 && !forceDef && !cx.forceDef && !isAsync(fn)) return 'lambda *args: None';

        const value = !cx.forceDef && !forceDef && !isAsync(fn) && body(fn) && !needsLine(body(fn)) && body(fn);

        if (value && fn.parameters.every((one) => ts.isIdentifier(one.name))) {
            const scope = new Set(cx.scope);
            const params = fn.parameters.map((one) => target(one.name, scope));

            // The arguments a JavaScript function leaves unread.
            if (params.length < (cx.arity ?? pythonArity(fn))) params.push('*_');
            return `lambda${params.length ? ` ${params.join(', ')}` : ''}: ${expr(value, { ...cx, scope, arity: undefined }, LAMBDA)}`;
        }
        if (!cx.hoists) unsupported(fn, 'a function outside a function');
        if (cx.hoisted.has(fn)) return cx.hoisted.get(fn);
        if (!cx.extraParams && loopNames(fn, cx).length) unsupported(fn, "a function of statements reading a callback's names");

        const local = fresh(cx.hoistAs ?? base, cx);

        cx.hoisted.set(fn, local);
        cx.hoists.push(def(local, fn, { ...cx, level: cx.statementLevel }));
        return local;
    };

    const fresh = (base, cx) => {
        let local = base;

        for (let n = 2; cx.taken.has(local); n += 1) local = `${base}_${n}`;
        cx.taken.add(local);
        return local;
    };

    // --- JSX ------------------------------------------------------------------

    const tagName = (tag, cx) => {
        if (ts.isIdentifier(tag) && /^[a-z]/.test(tag.text) && !tag.text.includes('.')) return tag.text;
        // A fragment with a key, React's own component.
        if (tag.getText() === `${reactNamespace}.Fragment` || (ts.isIdentifier(tag) && react.get(tag.text) === 'Fragment')) return `{${reactValue('Fragment')}}`;
        if (ts.isIdentifier(tag) || ts.isPropertyAccessExpression(tag)) return `{${expr(tag, cx, PRIMARY)}}`;
        return unsupported(tag, 'a tag');
    };

    // A field of the t-string: a dict apart from its braces, which `{{` would
    // escape.
    const field = (node, cx) => {
        const value = expr(node, { ...cx, inField: true });

        // A lambda's colon would start the field's format: Python asks for
        // its parentheses.
        if (/^lambda\b/.test(value)) return `{(${value})}`;
        return value.startsWith('{') ? `{ ${value} }` : `{${value}}`;
    };

    const constant = (node) => {
        const one = unwrap(node);

        return written(one) || [k.TrueKeyword, k.FalseKeyword, k.NullKeyword].includes(one.kind);
    };
    // A string or a number as it is written, no name of Python's.
    const written = (node) => {
        const one = unwrap(node);

        return ts.isStringLiteral(one) || ts.isNumericLiteral(one) || ts.isNoSubstitutionTemplateLiteral(one);
    };

    // An attribute on its line at `level`: a call or a dict too long for it,
    // one argument or one entry a line.
    const attribute = (one, cx, level, flat) => {
        if (ts.isJsxSpreadAttribute(one)) return `...${field(one.expression, { ...cx, level })}`;

        const attr = DOM_NAMES[one.name.getText()] ?? one.name.getText();
        const value = one.initializer;
        const text = value && (ts.isStringLiteral(value) ? decoded(value.text) : value.expression && ts.isStringLiteral(value.expression) ? value.expression.text : null);

        if (value === undefined) return attr;
        if (text !== null && !text.includes('"')) return `${attr}="${braces(text)}"`;
        if (text !== null) return `${attr}={${string(text)}}`;
        if (value.expression === undefined) return unsupported(one, 'an empty attribute');

        const inner = unwrap(value.expression);
        const fallback = ts.isPropertyAccessExpression(inner) ? propDefault(one.parent.parent.tagName, one.name.getText(), cx) : null;
        // A function is named after its attribute as JSX spells it: className's
        // is class_name, `class` being Python's own.
        const named = snake(one.name.getText());
        const at = { ...cx, level, hoistAs: /^on[A-Z]/.test(attr) || isFunction(inner) ? named : cx.hoistAs, fallback };
        const line = `${attr}=${field(value.expression, at)}`;

        if (flat || line.includes('\n') || pad(level).length + line.length <= WIDTH) return line;
        // A lambda too long for its line, a def of its own; kept where it
        // reads a loop's names, which a def taken out of the loop would not see.
        if (isFunction(inner) && cx.hoists && !loopNames(inner, at).length) return `${attr}={${callable(inner, at, named, true)}}`;
        if (ts.isObjectLiteralExpression(inner)) return `${attr}={ ${pretty(inner, { ...at, inField: true }, level)} }`;

        const long = ts.isCallExpression(inner) && inner.arguments.filter((arg) => expr(arg, cx).length > 40).length > 1;

        if (!long) return line;

        const args = inner.arguments.map((arg) => `${pad(level + 1)}${expr(arg, { ...at, level: level + 1 })},`);

        return `${attr}={${expr(inner.expression, cx, PRIMARY)}(\n${args.join('\n')}\n${pad(level)})}`;
    };

    // The children, in runs a t-string can put on lines of their own: htm drops
    // a line break and the spaces around it as JSX does, so a run ends where a
    // text does not touch its neighbour.
    const runs = (list) => {
        const parts = [];

        for (const one of list) {
            if (ts.isJsxText(one)) {
                const text = jsxText(one.text);

                if (text) {
                    parts.push({
                        text: braces(text),
                        before: !/^[ \t]*[\r\n]/.test(one.text),
                        after: !/[\r\n][ \t]*$/.test(one.text),
                        space: [text.startsWith(' '), text.endsWith(' ')]
                    });
                }
            } else if (ts.isJsxExpression(one)) {
                if (one.expression) parts.push({ node: one.expression });
            } else {
                parts.push({ node: one, element: true });
            }
        }

        const grouped = [];

        parts.forEach((part, at) => {
            const previous = parts[at - 1];
            const tight = previous && ((previous.text !== undefined && previous.after) || (part.text !== undefined && part.before));

            if (tight) grouped.at(-1).push(part);
            else grouped.push([part]);
        });

        return grouped;
    };

    const run = (parts, cx, level, flat) =>
        parts
            .map((part) => {
                if (part.text !== undefined) return part.text;
                if (part.element) return markup(part.node, cx, level, flat || parts.length > 1);
                return field(part.node, { ...cx, level });
            })
            .join('');

    // An element whose first line stands at `level`; `flat` keeps it on one,
    // `spread` puts its attributes on lines of their own.
    const markup = (node, cx, level, flat = false, spread = false) => {
        if (ts.isJsxFragment(node)) {
            const lines = runs(node.children).map((parts) => run(parts, cx, level, flat));

            return lines.join(flat ? '' : `\n${pad(level)}`);
        }

        const opening = ts.isJsxElement(node) ? node.openingElement : node;
        const tag = tagName(opening.tagName, cx);
        let attributes = opening.attributes.properties.map((one) => attribute(one, cx, level + 1, flat));
        let head = [tag, ...attributes].join(' ');
        const long = pad(level).length + head.length > WIDTH;
        // A lone dict too long for the tag's line goes on its own, as Prettier puts it.
        const [lone] = opening.attributes.properties;
        const dict = attributes.length === 1 && ts.isJsxAttribute(lone) && lone.initializer?.expression && ts.isObjectLiteralExpression(unwrap(lone.initializer.expression));
        const split = !flat && (attributes.length > 1 ? spread || long || head.includes('\n') : dict && pad(level).length + head.length + 2 > WIDTH && !head.includes('\n'));

        // A lone attribute of several lines stays on the tag's own.
        if (!split && head.includes('\n')) {
            attributes = opening.attributes.properties.map((one) => attribute(one, cx, level, flat));
            head = [tag, ...attributes].join(' ');
        }
        const open = split ? `<${tag}\n${attributes.map((one) => `${pad(level + 1)}${one}`).join('\n')}\n${pad(level)}` : `<${head}`;

        if (ts.isJsxSelfClosingElement(node)) return split ? `${open}/>` : `${open} />`;

        const close = `</${tag}>`;
        const groups = runs(node.children);

        if (groups.length === 0) return `${open}>${close}`;

        const first = groups[0][0];
        const last = groups.at(-1).at(-1);
        const touching = first.space?.[0] || last.space?.[1];
        const inline = `${open}>${groups.map((parts) => run(parts, cx, level, true)).join('')}${close}`;

        if (flat || touching) return inline;
        if (!split && groups.length === 1 && !groups[0].some((part) => part.element) && !inline.includes('\n') && pad(level).length + inline.length <= WIDTH) {
            return inline;
        }

        const lines = groups.map((parts) => `${pad(level + 1)}${run(parts, cx, level + 1, false)}`);

        return `${open}>\n${lines.join('\n')}\n${pad(level)}${close}`;
    };

    const hasElementChildren = (node) =>
        (ts.isJsxElement(node) || ts.isJsxFragment(node)) && node.children.some((one) => !ts.isJsxText(one) && !ts.isJsxExpression(one));

    // A JSX tree as a t-string, at `column` of a line at `cx.level`: there if it
    // fits on that line, else its markup on lines of its own.
    const tstring = (tree, cx, column) => {
        const node = unwrap(tree);
        const level = cx.level;
        const flat = markup(node, cx, 0, true);
        const fits = !flat.includes('\n') && !hasElementChildren(node) && column + flat.length + 3 <= WIDTH;

        if (fits) {
            const quote = quotes(flat, false, cx.quote);

            return `t${quote}${flat}${quote}`;
        }

        // An element of no other element that its line could not hold: one
        // attribute a line.
        const spread = !hasElementChildren(node);
        const quote = quotes(markup(node, { ...cx, quote: '"' }, level + 1, false, spread), true, cx.quote);
        const text = markup(node, { ...cx, quote: quote[0] }, level + 1, false, spread);

        return `t${quote}\n${pad(level + 1)}${text}\n${pad(level)}${quote}`;
    };

    // JSX inside an expression: a t-string where it stands if it holds on one
    // line, else a local of its own before the statement, where building it
    // early can fail on nothing.
    const nested = (node, cx) => {
        if (cx.hoisted?.has(node)) return cx.hoisted.get(node);

        const inline = tstring(node, { ...cx, keepJsx: true }, pad(cx.level).length + 20);

        if (cx.hoists && !cx.keepJsx && inline.includes('\n') && safe(node, cx)) {
            const tag = ts.isJsxFragment(node) ? 'fragment' : (ts.isJsxElement(node) ? node.openingElement : node).tagName.getText().split('.').at(-1);
            const local = fresh(snake(tag[0].toLowerCase() + tag.slice(1)), cx);
            const text = tstring(node, { ...cx, keepJsx: true, quote: null, inField: false, level: cx.statementLevel }, pad(cx.statementLevel).length + local.length + 3);

            cx.hoisted.set(node, local);
            cx.hoists.push([`${pad(cx.statementLevel)}${local} = ${text}`]);
            return local;
        }

        return inline;
    };

    const safe = (node, cx) => {
        for (let up = node.parent; up && up !== cx.statement; up = up.parent) {
            if (ts.isArrowFunction(up) || ts.isFunctionExpression(up)) return false;
        }

        const ok = (one) => {
            if (ts.isJsxText(one) || ts.isStringLiteral(one) || ts.isNumericLiteral(one)) return true;
            if (one.kind === k.TrueKeyword || one.kind === k.FalseKeyword || one.kind === k.NullKeyword) return true;
            if (ts.isIdentifier(one)) return true;
            if (ts.isPropertyAccessExpression(one)) return ts.isIdentifier(one.expression) && imported.has(one.expression.text);
            if (ts.isCallExpression(one)) {
                return ts.isIdentifier(one.expression) && (one.expression.text === 'cn' || variantMakers.has(one.expression.text)) && one.arguments.every(ok);
            }
            if (ts.isJsxElement(one) || ts.isJsxSelfClosingElement(one) || ts.isJsxFragment(one) || ts.isJsxOpeningElement(one)) {
                return ts.forEachChild(one, (child) => (ts.isJsxClosingElement(child) || ok(child) ? undefined : true)) === undefined;
            }
            if (ts.isJsxAttributes(one) || ts.isJsxAttribute(one) || ts.isJsxExpression(one) || ts.isJsxSpreadAttribute(one) || ts.isParenthesizedExpression(one) || ts.isBinaryExpression(one) || ts.isConditionalExpression(one) || ts.isTemplateExpression(one) || ts.isTemplateSpan(one) || ts.isObjectLiteralExpression(one) || ts.isPropertyAssignment(one) || ts.isShorthandPropertyAssignment(one) || ts.isPrefixUnaryExpression(one)) {
                return ts.forEachChild(one, (child) => (ok(child) ? undefined : true)) === undefined;
            }
            return one.kind === k.TemplateHead || one.kind === k.TemplateMiddle || one.kind === k.TemplateTail || ts.isToken(one);
        };

        return ok(node);
    };

    // --- Layout of long expressions ----------------------------------------

    // A dict or a list too long for its line, one entry a line; a call, one
    // argument a line.
    const pretty = (node, cx, level, column = level * 4) => {
        const flat = expr(node, cx);
        const indent = pad(level + 1);
        const one = unwrap(node);
        const at = { ...cx, level: level + 1 };

        if (!flat.includes('\n') && flat.length + column <= WIDTH - 4) return flat;
        if (ts.isObjectLiteralExpression(one)) {
            const lines = one.properties.map((member) => {
                if (ts.isPropertyAssignment(member)) return `${indent}${key(member.name, at)}: ${pretty(member.initializer, at, level + 1, (level + 1) * 4 + key(member.name, at).length + 2)},`;
                return `${indent}${entry(member, at)},`;
            });

            return `{\n${lines.join('\n')}\n${pad(level)}}`;
        }
        // An item spread among the others, `...rows`, Python's `*rows`.
        const item = (node) => (ts.isSpreadElement(node) ? `*${pretty(node.expression, at, level + 1)}` : pretty(node, at, level + 1));

        if (ts.isArrayLiteralExpression(one)) {
            return `[\n${one.elements.map((node) => `${indent}${item(node)},`).join('\n')}\n${pad(level)}]`;
        }
        if (ts.isCallExpression(one) && !flat.endsWith(']') && one.arguments.length) {
            const head = flat.slice(0, flat.indexOf('('));
            const hook = reactName(unwrap(one.expression));
            const args = hook ? hookArguments(hook, one.arguments, at) : null;
            const texts = args ?? one.arguments.map(item);
            // Laid out by its arguments where Python's call is JavaScript's,
            // not one the translation writes otherwise: `"\n".join(lines)`.
            const flatArgs = args ?? one.arguments.map((node) => (ts.isSpreadElement(node) ? `*${expr(node.expression, cx)}` : expr(node, cx)));

            if (head && !head.includes(' ') && flat === `${head}(${flatArgs.join(', ')})`) {
                return `${head}(\n${texts.map((text, at_) => `${indent}${args ? prettyText(one.arguments[at_], text, at, level + 1) : text},`).join('\n')}\n${pad(level)})`;
            }
        }
        if (isFunction(one) && body(one)) {
            const scope = new Set(cx.scope);
            const params = one.parameters.map((p) => target(p.name, scope));

            return `lambda${params.length ? ` ${params.join(', ')}` : ''}: ${pretty(body(one), { ...cx, scope }, level, column + 8)}`;
        }
        return flat;
    };

    const prettyText = (node, text, cx, level) => {
        if (text.length + level * 4 <= WIDTH - 4 || !node) return text;
        if (isFunction(node) && body(unwrap(node)) && text.startsWith('lambda')) return pretty(node, cx, level);
        return text;
    };

    // --- Statements -------------------------------------------------------

    // A function as a def at `cx.level`: a component's props as keywords, a
    // hook's or a helper's parameters as they are.
    // `class FadeInAnimation { … }`, a Python class: its fields set first in
    // `__init__`, its methods handed `self`, which `this` is; an Error's, an
    // Exception's. React's class components, and the browser's own classes,
    // a custom element's, are JavaScript's alone.
    const classDef = (node, cx) => {
        const level = cx.level;
        const title = node.name ? node.name.text : unsupported(node, 'a class of no name');
        const base = node.heritageClauses?.find((one) => one.token === k.ExtendsKeyword)?.types[0]?.expression;
        const baseDeclaration = base && aliased(base)?.valueDeclaration;
        const parent = !base ? '' : base.getText() === 'Error' ? 'Exception' : baseDeclaration && ts.isClassDeclaration(baseDeclaration) && ownFile(baseDeclaration) ? expr(base, cx) : null;

        if (base && ['Component', 'PureComponent'].includes(hookName(base))) unsupported(node, "a class component, React's former API");
        if (parent === null) unsupported(node, "a class of one of JavaScript's");

        const members = { fields: [], statics: [], methods: [] };
        const constructor = node.members.find(ts.isConstructorDeclaration);
        const inside = { ...cx, level: level + 1, statementLevel: level + 1, hoists: [], hoisted: new Map() };

        for (const member of node.members) {
            const name = member.name && (ts.isPrivateIdentifier(member.name) ? `_${member.name.text.slice(1)}` : member.name.getText());
            const isStatic = member.modifiers?.some((one) => one.kind === k.StaticKeyword);

            if (ts.isPropertyDeclaration(member)) {
                const value = member.initializer ? expr(member.initializer, { ...inside, self: true }) : 'None';

                (isStatic ? members.statics : members.fields).push(isStatic ? `${pad(level + 1)}${name} = ${value}` : `${pad(level + 2)}self.${name} = ${value}`);
            } else if (ts.isMethodDeclaration(member) || ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
                const decorated = isStatic ? [`${pad(level + 1)}@staticmethod`] : ts.isGetAccessorDeclaration(member) ? [`${pad(level + 1)}@property`] : ts.isSetAccessorDeclaration(member) ? [`${pad(level + 1)}@${name}.setter`] : [];

                members.methods.push(def(name, member, { ...inside, method: !isStatic }, decorated));
            } else if (!ts.isConstructorDeclaration(member) && !ts.isSemicolonClassElement(member)) {
                unsupported(member, 'a member of a class');
            }
        }

        // `__init__`, the fields' values and then the constructor's body.
        const init = constructor ? def('__init__', constructor, { ...inside, method: true }) : members.fields.length ? [`${pad(level + 1)}def __init__(self):`] : [];
        const initLines = init.length ? [init[0], ...members.fields, ...init.slice(1).filter((line) => !(members.fields.length && line === `${pad(level + 2)}pass`))] : [];
        const body = [...members.statics, ...[initLines, ...members.methods].filter((one) => one.length).flatMap((one, at) => (at || members.statics.length ? ['', ...one] : one))];

        return [`${pad(level)}class ${title}${parent ? `(${parent})` : ''}:`, ...(body.length ? body : [`${pad(level + 1)}pass`])];
    };

    const def = (title, fn, cx, decorated = []) => {
        const level = cx.level;
        const scope = new Set(cx.scope);
        const taken = new Set(cx.taken);
        const params = [];
        const head = [];
        const first = fn.parameters[0];
        const component = /^[A-Z]/.test(title) && (fn.parameters.length <= 1 || Boolean(cx.forwarded));

        if (component && first && ts.isObjectBindingPattern(first.name)) {
            const rest = first.name.elements.find((one) => one.dotDotDotToken)?.name.text ?? 'props';
            // `"data-slot": dataSlot` and `from`, props no keyword argument can
            // name, taken out of the others as JavaScript's rest leaves them out.
            const quoted = first.name.elements.filter(
                (one) => (one.propertyName && ts.isStringLiteral(one.propertyName)) || (!one.dotDotDotToken && KEYWORDS.has((one.propertyName ?? one.name).getText()))
            );

            for (const one of first.name.elements) {
                const prop = (one.propertyName ?? one.name).getText();

                // A prop keeps the name its callers hand it under.
                scope.delete(one.name.text);
                if (quoted.includes(one)) {
                    const named = string((one.propertyName ?? one.name).text);

                    scope.add(one.name.text);
                    taken.add(snake(one.name.text));
                    head.push(`${pad(level + 1)}${snake(one.name.text)} = ${rest}.pop(${named}${one.initializer ? `, ${expr(one.initializer, { ...cx, scope })}` : ', None'})`);
                    continue;
                }
                if (one.dotDotDotToken) {
                    params.push(`**${one.name.text}`);
                    taken.add(one.name.text);
                    continue;
                }
                params.push(`${prop}=${one.initializer ? expr(one.initializer, { ...cx, scope }) : 'None'}`);
                taken.add(prop);
                if (one.propertyName) {
                    // `open: openProp`, the prop under the name the body reads.
                    scope.add(one.name.text);
                    taken.add(snake(one.name.text));
                    head.push(`${pad(level + 1)}${snake(one.name.text)} = ${prop}`);
                }
            }
            // Handed props it does not take, as `<CalendarInner {...props} />`
            // hands them or recharts its tooltip's content, a component leaves
            // them, as JavaScript's does.
            if (!first.name.elements.some((one) => one.dotDotDotToken)) params.push(quoted.length ? `**${rest}` : '**_');
            if (quoted.length) taken.add(rest);
        } else if (component && first && ts.isIdentifier(first.name)) {
            params.push(`**${first.name.text}`);
            taken.add(first.name.text);
        } else {
            for (const one of fn.parameters) {
                if (cx.flatParams && ts.isArrayBindingPattern(one.name)) {
                    for (const item of one.name.elements) params.push(ts.isOmittedExpression(item) ? fresh('_', { taken }) : target(item.name, scope));
                    continue;
                }
                // `({ row }) => ...`, the props a library hands, read as a
                // declaration reads them.
                if (ts.isObjectBindingPattern(one.name)) {
                    const local = fresh('props', { taken });

                    params.push(local);
                    head.push(...unpacked(one.name, local, one, { ...cx, scope, taken, level: level + 1 }));
                    continue;
                }
                if (!ts.isIdentifier(one.name)) {
                    const local = fresh('pair', { taken });

                    params.push(local);
                    head.push(`${pad(level + 1)}${target(one.name, scope)} = ${local}`);
                    continue;
                }
                scope.add(one.name.text);
                taken.add(snake(one.name.text));
                params.push(one.initializer ? `${snake(one.name.text)}=${expr(one.initializer, { ...cx, scope })}` : snake(one.name.text));
            }
            params.push(...(cx.extraParams ?? []));
            if (fn.parameters.length < pythonArity(fn)) params.push('*_');
        }

        // A method's instance, which its `this` reads.
        if (cx.method) params.unshift('self');

        // The ref a forwardRef hands its function second, a prop in React 19.
        const forwardedRef = cx.forwarded ? fn.parameters[1] : null;

        if (forwardedRef) {
            if (!ts.isIdentifier(forwardedRef.name)) unsupported(forwardedRef, 'a ref unpacked');

            const at = params.findIndex((one) => one.startsWith('**'));

            params.splice(at === -1 ? params.length : at, 0, 'ref=None');
            taken.add('ref');
            if (forwardedRef.name.text !== 'ref') {
                scope.add(forwardedRef.name.text);
                taken.add(snake(forwardedRef.name.text));
                head.push(`${pad(level + 1)}${snake(forwardedRef.name.text)} = ref`);
            }
        }

        const inner = {
            ...cx,
            scope,
            taken,
            level: level + 1,
            statementLevel: level + 1,
            hoistAs: undefined,
            keepJsx: false,
            inField: false,
            quote: null,
            forceDef: false,
            flatParams: false,
            extraParams: undefined,
            forwarded: false,
            effect: Boolean(cx.effectBody),
            effectBody: false,
            // `this`: a method's own, an arrow function's its method's.
            method: false,
            self: cx.method || (ts.isArrowFunction(fn) && Boolean(cx.self)),
            // A body of one expression is the def's statement: the names of
            // the loops around it stop at its parameters.
            statement: ts.isBlock(fn.body) ? cx.statement : fn.body
        };
        const lines = ts.isBlock(fn.body) ? block(fn.body.statements, inner) : [...returned(fn.body, inner)];
        const { outer, module } = closureWrites(fn, inner);
        const declared = [...(module.size ? [`${pad(level + 1)}global ${[...module].join(', ')}`] : []), ...(outer.size ? [`${pad(level + 1)}nonlocal ${[...outer].join(', ')}`] : [])];
        const bodyLines = [...declared, ...head, ...(head.length && lines.length ? [''] : []), ...lines];
        // A prop keeps its name, and one named as a function the translation
        // calls in the body, `format`, would hide it: named, not written.
        const hidden = params.map((one) => one.split('=')[0]).find((one) => BUILTINS.has(one) && bodyLines.some((line) => new RegExp(`(?<![\\w.])${one}\\(`).test(line)));

        if (hidden) unsupported(fn, `a prop named as ${hidden}(), which the body calls`);
        // Brython's loop, which Bryntime hands a coroutine JavaScript calls.
        if (isAsync(fn)) need('browser', 'aio');
        return [...decorated, `${pad(level)}${isAsync(fn) ? 'async ' : ''}def ${title}(${params.join(', ')}):`, ...(bodyLines.length ? bodyLines : [`${pad(level + 1)}pass`])];
    };

    // The names a function writes of an enclosing function's, or of the
    // module's, as a closure of JavaScript writes them with `=`: Python's
    // `nonlocal` and `global`.
    const closureWrites = (fn, cx) => {
        const outer = new Set();
        const module = new Set();
        const visit = (node) => {
            if (node !== fn.body && ts.isFunctionLike(node)) return;

            const counted = (ts.isPostfixUnaryExpression(node) || ts.isPrefixUnaryExpression(node)) && [k.PlusPlusToken, k.MinusMinusToken].includes(node.operator);
            const written = ts.isBinaryExpression(node) && ASSIGNMENTS[node.operatorToken.kind] ? unwrap(node.left) : counted ? unwrap(node.operand) : null;
            const declaration = written && ts.isIdentifier(written) ? checker.getSymbolAtLocation(written)?.valueDeclaration : null;

            if (declaration && (ts.isVariableDeclaration(declaration) || ts.isParameter(declaration))) {
                const home = ts.findAncestor(declaration.parent, ts.isFunctionLike);

                if (home !== fn) (home ? outer : module).add(expr(written, cx));
            }
            ts.forEachChild(node, visit);
        };

        visit(fn.body);
        return { outer, module };
    };

    const returned = (value, cx) => {
        const hoists = [];
        // What an effect hands back is its cleanup.
        const at = { ...cx, hoists, hoisted: new Map(), statement: value, hoistAs: cx.effect && isFunction(value) ? 'cleanup' : cx.hoistAs };
        const line = isJsx(value) ? `${pad(cx.level)}return ${tstring(value, at, pad(cx.level).length + 7)}` : `${pad(cx.level)}return ${pretty(value, at, cx.level, pad(cx.level).length + 7)}`;

        return [...flush(hoists), line];
    };

    // Statements, with the blank lines and the comments their source has, and
    // one around each def, as PEP 8 has it.
    const block = (statements, cx) => {
        const lines = [];
        const text = source.text;
        const isDef = (line) => line.startsWith(`${pad(cx.level)}def `);
        let afterDef = false;

        statements.forEach((one, at) => {
            if (ts.isEmptyStatement(one)) return;

            const before = text.slice(at === 0 ? one.getFullStart() : statements[at - 1].end, one.getStart());
            const comments = (ts.getLeadingCommentRanges(text, one.getFullStart()) ?? []).map((range) => text.slice(range.pos, range.end));
            const chunk = [];

            for (const comment of comments) {
                for (const line of comment.replace(/^\/\*+|\*+\/$/g, '').replace(/^\/\/ ?/gm, '').split('\n')) {
                    const words = line.replace(/^\s*\*? ?/, '').trimEnd();

                    if (words || comment.startsWith('//')) chunk.push(`${pad(cx.level)}# ${words}`.trimEnd());
                }
            }

            const own = statement(one, cx);
            const hasDef = own.some(isDef);

            if (lines.length && lines.at(-1) !== '' && (afterDef || (hasDef && isDef(own.find((line) => line.trim())) ) || /\n[ \t]*\n/.test(before.split(/\/[/*]/)[0]))) lines.push('');
            lines.push(...chunk, ...own);
            afterDef = hasDef;
        });

        return lines;
    };

    // Each def taken out before its statement, a blank line after it; a name
    // the statement reads, none.
    const flush = (hoists) => hoists.flatMap((lines) => (lines.tight ? lines : [...lines, '']));

    const statement = (node, cx) => {
        const hoists = [];
        const at = { ...cx, hoists, hoisted: new Map(), statement: node, statementLevel: cx.level };
        const indent = pad(cx.level);
        let lines;

        if (ts.isReturnStatement(node)) {
            if (!node.expression) lines = [`${indent}return`];
            // What it takes out before it, at its own level, inside an `if`'s body.
            else return returned(node.expression, { ...cx, statementLevel: cx.level });
        } else if (ts.isVariableStatement(node)) {
            lines = node.declarationList.declarations.flatMap((one) => declaration(one, at));
        } else if (ts.isExpressionStatement(node)) {
            lines = expressionStatement(node.expression, at);
        } else if (ts.isIfStatement(node)) {
            lines = conditional(node, at, 'if');
        } else if (ts.isThrowStatement(node)) {
            const error = unwrap(node.expression);
            const caught = ts.isIdentifier(error) && checker.getSymbolAtLocation(error)?.valueDeclaration?.parent;

            // `throw error` in the catch that caught it: raised again.
            const made = (ts.isNewExpression(error) || ts.isCallExpression(error)) && aliased(error.expression)?.valueDeclaration;

            if (caught && ts.isCatchClause(caught) && ts.findAncestor(node, (one) => one === caught.block)) {
                lines = [`${indent}raise`];
            } else if (made && ts.isClassDeclaration(made) && ownFile(made)) {
                // `throw new AbortError()`, an Exception of the project's.
                lines = [`${indent}raise ${expr(error, at)}`];
            } else {
                // `new Error(…)`, or `Error(…)`, the same in JavaScript.
                if (!(ts.isNewExpression(error) || ts.isCallExpression(error)) || error.expression.getText() !== 'Error') unsupported(node, 'a throw');
                lines = [`${indent}raise RuntimeError(${(error.arguments ?? []).map((one) => expr(one, at)).join(', ')})`];
            }
        } else if (ts.isFunctionDeclaration(node)) {
            at.scope.add(node.name.text);
            lines = def(snake(node.name.text), node, at);
        } else if (ts.isBlock(node)) {
            lines = block(node.statements, cx);
        } else if (ts.isForOfStatement(node) || ts.isForInStatement(node) || ts.isForStatement(node) || ts.isWhileStatement(node)) {
            lines = loop(node, at);
        } else if (ts.isSwitchStatement(node)) {
            lines = switched(node, at);
        } else if (ts.isTryStatement(node)) {
            lines = attempted(node, at);
        } else if ((ts.isBreakStatement(node) || ts.isContinueStatement(node)) && !node.label) {
            lines = [`${indent}${ts.isBreakStatement(node) ? 'break' : 'continue'}`];
        } else if (ts.isEmptyStatement(node)) {
            lines = [];
        } else if (ts.isClassDeclaration(node)) {
            at.scope.add(node.name?.text);
            lines = classDef(node, at);
        } else {
            unsupported(node, 'a statement');
        }

        return [...flush(hoists), ...lines];
    };

    // A loop, as Python writes it: over a list, a str or a set as JavaScript
    // walks it, a Map's pairs by `.items()`, a dict's keys; `for (let i = a;
    // i < b; i++)` over a range; a `while` as it is.
    const loop = (node, cx) => {
        const indent = pad(cx.level);
        const inner = { ...cx, level: cx.level + 1 };
        const body = ts.isBlock(node.statement) ? block(node.statement.statements, inner) : statement(node.statement, inner);
        const lines = body.some((line) => line.trim()) ? body : [`${pad(inner.level)}pass`];

        if (ts.isWhileStatement(node)) return [`${indent}while ${truth(node.expression, cx)}:`, ...lines];

        const declared = node.initializer && ts.isVariableDeclarationList(node.initializer) && node.initializer.declarations.length === 1 ? node.initializer.declarations[0] : null;

        if (!declared) unsupported(node, 'a loop over a name not declared by it');
        // `for (let i = a; i < b; i++)`, up or down, by one or by a step: a
        // range, whose end Python leaves out, as `<` and `>` leave it.
        if (ts.isForStatement(node)) {
            const name = declared.name;
            const test = node.condition && unwrap(node.condition);
            const step = node.incrementor && unwrap(node.incrementor);
            const own = (one) => Boolean(one) && ts.isIdentifier(name) && ts.isIdentifier(unwrap(one)) && unwrap(one).text === name.text;
            const counted = (one) => (ts.isPostfixUnaryExpression(one) || ts.isPrefixUnaryExpression(one)) && [k.PlusPlusToken, k.MinusMinusToken].includes(one.operator) && own(one.operand);
            const stepped = (one) => ts.isBinaryExpression(one) && [k.PlusEqualsToken, k.MinusEqualsToken].includes(one.operatorToken.kind) && own(one.left);
            const up = step && (counted(step) ? step.operator === k.PlusPlusToken : stepped(step) ? step.operatorToken.kind === k.PlusEqualsToken : null);
            const ends = up === true ? [k.LessThanToken, k.LessThanEqualsToken] : up === false ? [k.GreaterThanToken, k.GreaterThanEqualsToken] : [];
            // `i < a && i < b && ready(i)`: its bounds, the nearest one the
            // range's end, and the rest tested before each turn, as JavaScript
            // tests the whole.
            const conjuncts = (one) => (ts.isBinaryExpression(one) && one.operatorToken.kind === k.AmpersandAmpersandToken ? [...conjuncts(unwrap(one.left)), ...conjuncts(unwrap(one.right))] : [one]);
            const parts = test ? conjuncts(test) : [];
            const bounds = parts.filter((one) => ts.isBinaryExpression(one) && own(one.left) && ends.includes(one.operatorToken.kind));
            const others = parts.filter((one) => !bounds.includes(one));

            if (!declared.initializer || !bounds.length) unsupported(node, 'a loop of another shape than a range');

            // What the body writes of the count, which a range would not see.
            const writes = (one) =>
                (ts.isBinaryExpression(one) && ASSIGNMENTS[one.operatorToken.kind] && own(one.left)) || counted(one) || Boolean(ts.forEachChild(one, writes));

            if (writes(node.statement)) unsupported(node, 'a loop whose body changes its count');

            const local = target(name, cx.scope);
            const from = expr(declared.initializer, cx);

            // A bound or a step the body may change, `labels.length` where it
            // pushes onto labels, or that runs code, `limit()`: a while, which
            // reads it before each turn, as JavaScript does, where a range read
            // it once.
            if ([...bounds.map((one) => one.right), ...(stepped(step) ? [step.right] : [])].some((one) => !still(one) || changedIn(node.statement, one))) {
                const continues = (one) => ts.isContinueStatement(one) || (!ts.isIterationStatement(one, false) && !ts.isFunctionLike(one) && Boolean(ts.forEachChild(one, continues)));

                if (continues(node.statement)) unsupported(node, 'a continue in a loop whose bound is read again at each turn');

                const next = counted(step) ? `${up ? '+=' : '-='} 1` : `${up ? '+=' : '-='} ${expr(step.right, cx)}`;

                return [`${indent}${local} = ${from}`, `${indent}while ${truth(node.condition, cx)}:`, ...lines, `${pad(inner.level)}${local} ${next}`];
            }
            const by = counted(step) ? (up ? '1' : '-1') : up ? expr(step.right, cx, UNARY) : `-${expr(step.right, cx, UNARY)}`;
            // `i <= b`, past b by one, `i >= b` before it.
            const end = (bound) => {
                const right = unwrap(bound.right);
                const shift = bound.operatorToken.kind === k.LessThanEqualsToken ? 1 : bound.operatorToken.kind === k.GreaterThanEqualsToken ? -1 : 0;

                return !shift ? expr(right, cx) : ts.isNumericLiteral(right) ? String(Number(right.text) + shift) : `${expr(right, cx, ADD)} ${shift > 0 ? '+' : '-'} 1`;
            };
            const to = bounds.length === 1 ? end(bounds[0]) : `${up ? 'min' : 'max'}(${bounds.map(end).join(', ')})`;
            const args = by === '1' ? (from === '0' ? [to] : [from, to]) : [from, to, by];
            const guard = others.length ? [`${pad(inner.level)}if not (${others.map((one) => truth(one, inner, AND + 1)).join(' and ')}):`, `${pad(inner.level + 1)}break`] : [];

            return [`${indent}for ${local} in range(${args.join(', ')}):`, ...guard, ...lines];
        }

        const binding = declared.name;
        let over = expr(node.expression, cx);
        let targets;

        if (ts.isForInStatement(node)) {
            if (!isDict(node.expression)) unsupported(node, "a loop over the keys of an object Python does not hand over as a dict");
            if (indexKeyed(node.expression)) helper('keys');
            return [`${indent}for ${target(binding, cx.scope)} in ${indexKeyed(node.expression) ? `keys(${over})` : over}:`, ...lines];
        }
        if (typeOf(node.expression).getSymbol()?.getName() === 'Map') over = `${expr(node.expression, cx, PRIMARY)}.items()`;
        if (ts.isArrayBindingPattern(binding)) {
            const names = binding.elements.map((one) => (ts.isOmittedExpression(one) ? '_' : target(one.name, cx.scope)));
            const rest = binding.elements.some((one) => !ts.isOmittedExpression(one) && one.dotDotDotToken);
            const item = checker.getTypeAtLocation(binding);
            // A tuple of as many items as the names, unpacked as it is; any
            // other list, its first ones, the rest left, as JavaScript leaves it.
            const exact = checker.isTupleType(item) && checker.getTypeArguments(item).length === names.length;

            targets = binding.elements.map((one, at) => (!ts.isOmittedExpression(one) && one.dotDotDotToken ? `*${names[at]}` : names[at]));
            if (!rest && !exact) targets.push('*_');
            targets = targets.join(', ');
        } else {
            targets = target(binding, cx.scope);
        }
        return [`${indent}for ${targets} in ${over}:`, ...lines];
    };

    const conditional = (node, cx, word) => {
        const indent = pad(cx.level);
        const inner = { ...cx, level: cx.level + 1 };
        const branch = (one) => (ts.isBlock(one) ? block(one.statements, inner) : statement(one, inner));
        const lines = [`${indent}${word} ${truth(node.expression, cx)}:`, ...branch(node.thenStatement)];

        if (node.elseStatement && ts.isIfStatement(node.elseStatement)) return [...lines, ...conditional(node.elseStatement, cx, 'elif')];
        if (node.elseStatement) return [...lines, `${indent}else:`, ...branch(node.elseStatement)];
        return lines;
    };

    // A try, Python's: JavaScript's catch takes every error, a JavaScript one
    // too, which Brython raises as an exception.
    const attempted = (node, cx) => {
        const indent = pad(cx.level);
        const inner = { ...cx, level: cx.level + 1 };
        const branch = (one) => {
            const body = block(one.statements, inner);

            return body.some((line) => line.trim()) ? body : [`${pad(inner.level)}pass`];
        };
        const lines = [`${indent}try:`, ...branch(node.tryBlock)];
        const binding = node.catchClause?.variableDeclaration?.name;

        if (binding && !ts.isIdentifier(binding)) unsupported(node.catchClause, 'a catch that unpacks its error');
        if (node.catchClause) lines.push(`${indent}except Exception${binding ? ` as ${target(binding, cx.scope)}` : ''}:`, ...branch(node.catchClause.block));
        if (node.finallyBlock) lines.push(`${indent}finally:`, ...branch(node.finallyBlock));
        return lines;
    };

    // A break of the statement it stands in, not of a loop or a switch inside it.
    const breaks = (one) =>
        (ts.isBreakStatement(one) && !one.label) || (!ts.isIterationStatement(one, false) && !ts.isSwitchStatement(one) && !ts.isFunctionLike(one) && Boolean(ts.forEachChild(one, breaks)));

    // A switch, an if and its elifs: each case's values compared as `===`
    // compares them, null as NULL and undefined as None, the default the else,
    // and `switch (true)`, each case its own test. Each case but the last ends
    // in a break, a return, a throw or a continue, as none falls into the next.
    const switched = (node, cx) => {
        const indent = pad(cx.level);
        const inner = { ...cx, level: cx.level + 1 };
        const always = unwrap(node.expression).kind === k.TrueKeyword;
        const clauses = node.caseBlock.clauses;
        const last = clauses.findLast((one) => one.statements.some((each) => !ts.isEmptyStatement(each)));
        const lines = [];
        // What reading twice would run twice, read once.
        const once = !always && !pure(node.expression);
        const subject = always ? null : once ? fresh('chosen', cx) : expr(node.expression, cx, COMPARE + 1);

        if (once) lines.push(`${indent}${subject} = ${expr(node.expression, cx)}`);

        // An empty case falls into the next, whose values it adds to.
        const groups = [];
        let values = [];
        let fallback = false;

        for (const clause of clauses) {
            // `case 'x': { … };`, its stray semicolon aside.
            const written = clause.statements.filter((one) => !ts.isEmptyStatement(one));

            if (ts.isDefaultClause(clause)) fallback = true;
            else values.push(clause.expression);
            if (!written.length) continue;

            const statements = written.length === 1 && ts.isBlock(written[0]) ? [...written[0].statements] : [...written];
            const end = statements.at(-1);

            if (clause !== last && !(end && (ts.isBreakStatement(end) || ts.isReturnStatement(end) || ts.isThrowStatement(end) || ts.isContinueStatement(end)))) {
                unsupported(clause, 'a case that falls into the next');
            }
            if (end && ts.isBreakStatement(end) && !end.label) statements.pop();
            if (statements.some(breaks)) unsupported(clause, 'a break before the end of its case');
            groups.push({ values, fallback, statements });
            values = [];
            fallback = false;
        }

        const nil = (one) => unwrap(one).kind === k.NullKeyword || (ts.isIdentifier(unwrap(one)) && unwrap(one).text === 'undefined');
        const absent = (one) => {
            if (unwrap(one).kind !== k.NullKeyword) return `${subject} is None`;
            need('javascript', 'NULL');
            return `${subject} is NULL`;
        };
        // A list or a dict, each case the same object or not, as === has it.
        const compared = (one) => (nil(one) ? absent(one) : `${subject} ${container(node.expression) ? 'is' : '=='} ${expr(one, cx, COMPARE + 1)}`);
        const test = (values) => {
            if (always) return values.map((one) => expr(one, cx, OR + 1)).join(' or ');
            // Cases that run code, `case pick("pear"):`, each read in turn up
            // to the one that matches, as JavaScript reads them.
            if (!values.every(still)) return values.map(compared).join(' or ');

            const tests = values.filter(nil).map(absent);
            const others = values.filter((one) => !nil(one));

            if (container(node.expression)) tests.push(...others.map(compared));
            else if (others.length === 1) tests.push(compared(others[0]));
            else if (others.length > 1) tests.push(`${subject} in (${others.map((one) => expr(one, cx)).join(', ')})`);
            return tests.join(' or ');
        };
        const branch = (statements) => {
            const body = block(statements, inner);

            return body.some((line) => line.trim()) ? body : [`${pad(inner.level)}pass`];
        };
        const cases = groups.filter((one) => !one.fallback);
        const otherwise = groups.find((one) => one.fallback);

        cases.forEach((one, at) => lines.push(`${indent}${at ? 'elif' : 'if'} ${test(one.values)}:`, ...branch(one.statements)));
        if (otherwise && cases.length) lines.push(`${indent}else:`, ...branch(otherwise.statements));
        else if (otherwise) lines.push(...block(otherwise.statements, cx));
        return lines;
    };

    const declaration = (one, cx) => {
        const indent = pad(cx.level);
        const value = one.initializer;
        const binding = one.name;

        if (ts.isIdentifier(binding)) {
            const local = snake(binding.text);

            cx.scope.add(binding.text);
            cx.taken.add(local);
            if (!value) return [`${indent}${local} = None`];
            if (isFunction(value)) return def(local, unwrap(value), cx);
            if (memoized(value)) return [`${indent}@memo`, ...def(local, memoized(value), cx)];

            const hook = ts.isCallExpression(unwrap(value)) && reactName(unwrap(value).expression);

            // `const f = useCallback(() => {...}, deps)`: the def, then the hook.
            if ((hook === 'useCallback' || hook === 'useMemo') && isFunction(unwrap(value).arguments[0]) && !body(unwrap(unwrap(value).arguments[0]))) {
                const [fn, ...rest] = unwrap(value).arguments;

                hooks.add(HOOKS[hook]);
                return [...def(local, unwrap(fn), cx), '', `${indent}${local} = ${HOOKS[hook]}(${[local, ...rest.map((arg) => expr(arg, cx))].join(', ')})`];
            }
            if (isJsx(value)) return [`${indent}${local} = ${tstring(value, cx, indent.length + local.length + 3)}`];

            // `x = a ?? b` of more than a name: a, then b where a is None or NULL.
            if (ts.isBinaryExpression(unwrap(value)) && unwrap(value).operatorToken.kind === k.QuestionQuestionToken && !ts.isIdentifier(unwrap(unwrap(value).left))) {
                need('javascript', 'NULL');
                return [`${indent}${local} = ${expr(unwrap(value).left, cx)}`, `${indent}if ${local} in (None, NULL):`, `${pad(cx.level + 1)}${local} = ${expr(unwrap(value).right, cx)}`];
            }
            return [`${indent}${local} = ${pretty(value, cx, cx.level, indent.length + local.length + 3)}`];
        }

        if (ts.isArrayBindingPattern(binding)) {
            const names = binding.elements.map((item) => (ts.isOmittedExpression(item) ? '_' : target(item.name, cx.scope)));
            const targets = binding.elements.map((item, at) => (item.dotDotDotToken ? `*${names[at]}` : names[at])).join(', ');

            names.forEach((item) => cx.taken.add(item));
            if (names.length === 1 && !binding.elements[0].dotDotDotToken) return [`${indent}${names[0]} = ${expr(value, cx, PRIMARY)}[0]`];
            return [`${indent}${targets} = ${pretty(value, cx, cx.level, indent.length + targets.length + 3)}`];
        }

        // `const { a, b = 1 } = value`: each read as a dict's, missing as None.
        const lines = [];
        let from = unwrap(value);
        let source_ = expr(value, cx);

        if (!ts.isIdentifier(from) || binding.elements.length === 1) {
            if (binding.elements.length > 1) {
                // The temporary named after what it holds: `sidebar` of
                // useSidebar(), `slot` of `slots[index] ?? {}`.
                const named = ts.isBinaryExpression(from) && from.operatorToken.kind === k.QuestionQuestionToken ? unwrap(from.left) : from;
                const callee = ts.isCallExpression(named) ? named.expression.getText().replace(/^use/, '') : '';
                const fromName = callee
                    ? snake(callee[0].toLowerCase() + callee.slice(1))
                    : ts.isElementAccessExpression(named) && ts.isPropertyAccessExpression(named.expression)
                      ? named.expression.name.text.replace(/s$/, '')
                      : 'value';
                const temp = fresh(snake(fromName), cx);

                if (ts.isBinaryExpression(from) && from.operatorToken.kind === k.QuestionQuestionToken && !pure(from.left)) {
                    need('javascript', 'NULL');
                    lines.push(`${indent}${temp} = ${expr(from.left, cx)}`, `${indent}if ${temp} in (None, NULL):`, `${pad(cx.level + 1)}${temp} = ${expr(from.right, cx)}`);
                } else {
                    lines.push(`${indent}${temp} = ${source_}`);
                }
                source_ = temp;
                from = null;
            } else {
                source_ = expr(value, cx, PRIMARY);
            }
        }

        // `slots[index] ?? {}`, an object or an empty dict, read by getattr().
        const either = ts.isBinaryExpression(unwrap(value)) && unwrap(value).operatorToken.kind === k.QuestionQuestionToken && ts.isObjectLiteralExpression(unwrap(unwrap(value).right));

        return [...lines, ...unpacked(binding, source_, value, cx, either)];
    };

    // `{ a, b = 1 }` read off `source_`, the value of `node`: a dict's keys,
    // missing as None, or an object's attributes, one it may not have by
    // getattr().
    const unpacked = (binding, source_, node, cx, either = false) => {
        const dict = isDict(node);
        const indent = pad(cx.level);
        const names = [];
        const reads = [];
        const defaults = [];
        let rest = null;

        for (const item of binding.elements) {
            // `...otherProps` of a dict: the keys the others leave it.
            if (item.dotDotDotToken && ts.isIdentifier(item.name) && dict) {
                rest = target(item.name, cx.scope);
                cx.taken.add(rest);
                continue;
            }
            if (item.dotDotDotToken || !ts.isIdentifier(item.name)) unsupported(item, 'a destructured rest');

            const prop = (item.propertyName ?? item.name).getText();
            const local = target(item.name, cx.scope);

            cx.taken.add(local);
            names.push(local);
            reads.push(
                dict
                    ? `${source_}.get(${string(prop)})`
                    : either || optional(node, prop)
                      ? `getattr(${source_}, ${string(prop)}, None)`
                      : KEYWORDS.has(prop)
                        ? `getattr(${source_}, ${string(prop)})`
                        : `${source_}.${prop}`
            );
            if (item.initializer) defaults.push([local, expr(item.initializer, cx)]);
        }

        const leftKeys = binding.elements.filter((one) => !one.dotDotDotToken).map((one) => string((one.propertyName ?? one.name).getText()));

        return [
            ...(names.length ? [`${indent}${names.join(', ')} = ${reads.join(', ')}`] : []),
            ...defaults.flatMap(([local, fallback]) => [`${indent}if ${local} is None:`, `${pad(cx.level + 1)}${local} = ${fallback}`]),
            ...(rest ? [`${indent}${rest} = {key: value for key, value in ${source_}.items() if key not in (${leftKeys.join(', ')}${leftKeys.length === 1 ? ',' : ''})}`] : [])
        ];
    };

    const expressionStatement = (node, cx) => {
        const indent = pad(cx.level);
        let one = unwrap(node);

        // `void sendMessage(x)`, what it reads left unread, as a statement's is.
        while (ts.isVoidExpression(one)) one = unwrap(one.expression);

        // `f?.(x)` and `a?.b()`: called where it stands.
        if (one.flags & ts.NodeFlags.OptionalChain) {
            const [whole, guards] = chain(one, cx);

            return guards.length ? [`${indent}if ${guards.join(' and ')}:`, `${pad(cx.level + 1)}${whole}`] : [`${indent}${whole}`];
        }
        if (ts.isBinaryExpression(one) && ASSIGNMENTS[one.operatorToken.kind]) {
            const left = unwrap(one.left);

            // `canvas.width = w`, the DOM's own, past Brython's DOMNode, which
            // would write the style's.
            if (ts.isPropertyAccessExpression(left) && DOMNODE_PROPERTIES.has(left.name.text) && domElement(left.expression)) {
                const owner = expr(left.expression, cx);
                const field_ = string(left.name.text);
                const operator = ASSIGNMENTS[one.operatorToken.kind];
                const value = operator === '=' ? expr(one.right, cx) : `window.Reflect.get(${owner}, ${field_}) ${operator[0]} ${expr(one.right, cx, ADD + 1)}`;

                need('browser', 'window');
                return [`${indent}window.Reflect.set(${owner}, ${field_}, ${value})`];
            }
            const target_ = ts.isPropertyAccessExpression(left) ? property(left, cx, 'write')[0] : ts.isElementAccessExpression(left) ? element(left, cx, 'write')[0] : expr(left, cx);

            if (ts.isIdentifier(left)) cx.scope.add(left.text);
            return [`${indent}${target_} ${ASSIGNMENTS[one.operatorToken.kind]} ${pretty(one.right, cx, cx.level, indent.length + target_.length + 3)}`];
        }
        // `items.forEach(add)`, a loop over what Python and JavaScript both walk:
        // the callback's body inside it, or the function called on each item,
        // and its index where it takes one. A body that returns, which leaves
        // its turn alone, is a def.
        if (ts.isCallExpression(one) && ts.isPropertyAccessExpression(one.expression) && one.expression.name.text === 'forEach' && one.arguments.length === 1 && sized(one.expression.expression)) {
            const fn = unwrap(one.arguments[0]);
            const list = one.expression.expression;
            const over = expr(list, cx);
            const returns = (node) => ts.isReturnStatement(node) || (!ts.isFunctionLike(node) && Boolean(ts.forEachChild(node, returns)));
            // A callback that may change the list, by its body or the project's
            // function it is, walks the items there at the start, as
            // JavaScript's forEach does, one taken off since left out.
            const named = isFunction(fn) ? fn : aliased(fn)?.valueDeclaration;
            const declared = named && ts.isVariableDeclaration(named) && named.initializer && isFunction(unwrap(named.initializer)) ? unwrap(named.initializer) : named;
            const changing = Boolean(declared && ownFile(declared) && declared.body && changedIn(declared.body, list));
            const held = changing && !pure(list) ? fresh('items', cx) : over;
            const inner = { ...cx, level: cx.level + (changing ? 2 : 1) };
            const each = (item, index) => {
                if (!changing) return [`${indent}${index ? `for ${index}, ${item} in enumerate(${over}):` : `for ${item} in ${over}:`}`];

                const at = index ?? fresh('index', cx);

                return [
                    ...(held === over ? [] : [`${indent}${held} = ${over}`]),
                    `${indent}for ${at} in range(len(${held})):`,
                    `${pad(cx.level + 1)}if ${at} < len(${held}):`,
                    ...(item === null ? [] : [`${pad(inner.level)}${item} = ${held}[${at}]`])
                ];
            };

            if (isFunction(fn) && fn.parameters.length <= 2 && fn.parameters.every((param) => ts.isIdentifier(param.name)) && !(ts.isBlock(fn.body) && returns(fn.body))) {
                const [item, index] = fn.parameters.map((param) => target(param.name, cx.scope));
                const body = ts.isBlock(fn.body) ? block(fn.body.statements, inner) : expressionStatement(fn.body, inner);

                return [...each(item ?? (changing ? null : '_'), index), ...(body.some((line) => line.trim()) ? body : [`${pad(inner.level)}pass`])];
            }

            const called = isFunction(fn) ? callable(fn, cx, 'each', true) : expr(fn, cx, PRIMARY);
            const takes = isFunction(fn) ? fn.parameters.length : Math.max(0, ...typeOf(fn).getCallSignatures().map((signature) => signature.getParameters().length));
            const item = fresh('item', cx);
            const index = takes >= 2 ? fresh('index', cx) : null;

            return [...each(item, index), `${pad(inner.level)}${called}(${index ? `${item}, ${index}` : item})`];
        }
        // `delete draft[id]`, a statement of its own: Python's `del`.
        if (ts.isDeleteExpression(one)) {
            const operand = unwrap(one.expression);

            if (ts.isElementAccessExpression(operand)) return [`${indent}del ${element(operand, cx, 'write')[0]}`];
            if (ts.isPropertyAccessExpression(operand)) return [`${indent}del ${property(operand, cx, 'write')[0]}`];
            unsupported(one, 'a delete of what is not a member');
        }
        // `count++`, a statement of its own: Python's `+= 1`.
        if ((ts.isPostfixUnaryExpression(one) || ts.isPrefixUnaryExpression(one)) && [k.PlusPlusToken, k.MinusMinusToken].includes(one.operator)) {
            const operand = unwrap(one.operand);
            const target_ = ts.isPropertyAccessExpression(operand) ? property(operand, cx, 'write')[0] : ts.isElementAccessExpression(operand) ? element(operand, cx, 'write')[0] : expr(operand, cx);

            return [`${indent}${target_} ${one.operator === k.PlusPlusToken ? '+=' : '-='} 1`];
        }
        // `fetchBio(person).then(show)`, and `.catch(fail)` after it or as its
        // second: Brython's loop runs the coroutine, then hands each its end.
        const settled = promised(one);

        if (settled) {
            need('browser', 'aio');
            const [done, failed] = settled.handlers.map((one_) => (one_ ? (isFunction(unwrap(one_)) ? callable(unwrap(one_), { ...cx, arity: 1 }, 'settled') : expr(one_, cx)) : 'None'));

            return [`${indent}aio.run(${[expr(settled.call, cx), done, ...(failed === 'None' ? [] : [failed])].join(', ')})`];
        }
        // A coroutine called and not awaited, which JavaScript runs at once and
        // Python once Brython's loop is handed it.
        if (ts.isCallExpression(one) && coroutine(one)) {
            need('browser', 'aio');
            return [`${indent}aio.run(${expr(one, cx)})`];
        }
        return [`${indent}${pretty(one, cx, cx.level, indent.length)}`];
    };

    // --- The module ------------------------------------------------------------

    const translate = () => {
        const moduleScope = new Set(own);
        const taken = new Set([...own].map(snake));
        const items = [];
        const cx = { scope: moduleScope, taken, level: 0, statementLevel: 0, quote: null };

        for (const node of source.statements) {
            // `export { DirectionProvider } from "…"`, names of the module's
            // own taken from JavaScript.
            if (ts.isExportDeclaration(node) && node.moduleSpecifier && node.exportClause && ts.isNamedExports(node.exportClause) && !node.isTypeOnly) {
                for (const one of node.exportClause.elements) {
                    if (one.isTypeOnly) continue;

                    const from = (one.propertyName ?? one.name).text;
                    const local = snake(one.name.text);

                    add(js, node.moduleSpecifier.text, { local, entry: from === local ? from : `${from} as ${local}` });
                    used.add(local);
                }
                continue;
            }
            // `export { ComboBoxPrimitive as Combobox }`, a name the module
            // hands out under another: bound to it.
            if (ts.isExportDeclaration(node) && !node.moduleSpecifier && node.exportClause && ts.isNamedExports(node.exportClause) && !node.isTypeOnly) {
                for (const one of node.exportClause.elements) {
                    if (one.isTypeOnly || !one.propertyName) continue;
                    items.push({ def: false, lines: [`${snake(one.name.text)} = ${name(one.propertyName, cx)}`] });
                }
                continue;
            }
            if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isEmptyStatement(node)) continue;
            if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression)) continue;
            // `export default ShippingForm`, a name the module has already;
            // `export default [...]`, `export default memo(List)`, a value it
            // names after itself, as the modules that import it do.
            if (ts.isExportAssignment(node)) {
                if (ts.isIdentifier(unwrap(node.expression))) continue;

                const title = defaultName(source);
                const hoists = [];
                const line = `${title} = ${pretty(node.expression, { ...cx, hoists, hoisted: new Map(), statement: node }, 0, title.length + 3)}`;

                for (const lines of hoists) items.push({ def: true, lines });
                items.push({ def: false, lines: [line] });
                continue;
            }
            if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) continue;
            if (ts.isClassDeclaration(node)) {
                items.push({ def: true, lines: classDef(node, cx) });
                continue;
            }

            if (ts.isFunctionDeclaration(node)) {
                items.push({ def: true, lines: def(snake(node.name.text), node, { ...cx, hoists: [], hoisted: new Map() }) });
            } else if (ts.isVariableStatement(node)) {
                for (const one of node.declarationList.declarations) {
                    const value = one.initializer;

                    // `const { promise, resolve } = …`, unpacked as a function's.
                    if (!ts.isIdentifier(one.name)) {
                        const hoists = [];
                        const lines = declaration(one, { ...cx, hoists, hoisted: new Map(), statement: node, statementLevel: 0 });

                        for (const each of hoists) items.push({ def: true, lines: each });
                        items.push({ def: false, lines });
                        continue;
                    }

                    const title = snake(one.name.text);

                    // `let guest;`, undefined until written.
                    if (!value) {
                        items.push({ def: false, lines: [`${title} = None`] });
                    } else if (isFunction(value)) {
                        items.push({ def: true, lines: def(title, unwrap(value), { ...cx, hoists: [], hoisted: new Map() }) });
                    } else if (forwarded(value)) {
                        items.push({ def: true, lines: def(title, forwarded(value), { ...cx, hoists: [], hoisted: new Map(), forwarded: true }) });
                    } else if (memoized(value)) {
                        items.push({ def: true, lines: ['@memo', ...def(title, memoized(value), { ...cx, hoists: [], hoisted: new Map() })] });
                    } else if (ts.isCallExpression(value) && value.expression.getText() === 'cva') {
                        // cva(base, variants, defaults, compound), one a line.
                        const [base, options] = value.arguments;
                        const parts = [expr(base, cx), ...cvaFields(options).map((field_) => (field_ ? pretty(field_, cx, 1) : 'None'))];

                        while (parts.at(-1) === 'None') parts.pop();
                        used.add('cva');
                        variantMakers.add(one.name.text);
                        items.push({ def: false, lines: [`${title} = cva(`, ...parts.map((part) => `    ${part},`), ')'] });
                    } else {
                        // Its functions, defs of the module's before it.
                        const hoists = [];
                        const line = `${title} = ${pretty(value, { ...cx, hoists, hoisted: new Map(), statement: one }, 0, title.length + 3)}`;

                        for (const lines of hoists) items.push({ def: true, lines });
                        items.push({ def: false, lines: [line] });
                    }
                }
            } else {
                // `Bar.displayName = "Bar"`, and any other statement of the
                // module, as a function's.
                items.push({ def: false, lines: statement(node, cx) });
            }
        }

        const usedEntry = (one) => used.has(one.local);
        const head = [];

        for (const module of ['browser', 'javascript']) {
            if (brython.has(module)) head.push(`from ${module} import ${[...brython.get(module)].sort().join(', ')}`);
        }
        if (hooks.size) head.push(`from reacthon import ${[...hooks].sort().join(', ')}`);
        for (const [from, names] of python) {
            for (const one of names.filter((one) => one.whole && usedEntry(one))) head.push(one.local === from ? `import ${from}` : `import ${from} as ${one.local}`);
        }
        for (const [from, names] of python) {
            const renamed = (one) => (one.name && snake(one.name) !== snake(one.local) ? `${snake(one.name)} as ${snake(one.local)}` : snake(one.local));
            const kept = names.filter((one) => !one.whole && usedEntry(one)).map((one) => (one.own ? one.local : renamed(one))).sort();
            const line = `from ${from} import ${kept.join(', ')}`;
            const wrapped = `    ${kept.join(', ')},`;

            if (!kept.length) continue;
            if (line.length <= WIDTH) head.push(line);
            else head.push(`from ${from} import (`, ...(wrapped.length <= WIDTH ? [wrapped] : kept.map((one) => `    ${one},`)), ')');
        }

        const jsEntries = [...js].map(([from, names]) => [from, names.filter(usedEntry)]).filter(([, names]) => names.length);

        if (jsEntries.length) {
            const listed = ([from, names]) => `${string(from)}: [${names.map((one) => string(one.entry)).join(', ')}]`;
            const flat = `__js__ = {${jsEntries.map(listed).join(', ')}}`;
            // An entry too long for its line, one name a line.
            const entry = ([from, names]) =>
                `    ${listed([from, names])},`.length <= WIDTH
                    ? `    ${listed([from, names])},`
                    : `    ${string(from)}: [\n${names.map((one) => `        ${string(one.entry)},`).join('\n')}\n    ],`;

            if (head.length) head.push('');
            head.push(flat.length <= WIDTH ? flat : `__js__ = {\n${jsEntries.map(entry).join('\n')}\n}`);
        }

        // Two blank lines around a function, one between two assignments.
        let text = head.join('\n');

        items.forEach((item, at) => {
            const previous = at === 0 ? null : items[at - 1];
            const blank = item.def || previous?.def ? 2 : 1;

            text += text ? `${'\n'.repeat(blank + 1)}${item.lines.join('\n')}` : item.lines.join('\n');
        });

        return `${text.replace(/[ \t]+$/gm, '')}\n`;
    };

    return translate;
}

// The options of a program with no tsconfig of its own.
const DEFAULTS = { jsx: ts.JsxEmit.Preserve, strict: true, skipLibCheck: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };

// The TypeScript program of the files, for its checker: the project's own
// tsconfig where there is one, a Vite project's `tsconfig.app.json`, which
// holds its paths, or a Next.js project's `tsconfig.json`; `aliases` in place
// of its paths where the caller gives them.
function compilerOptions(aliases) {
    const config =
        ts.findConfigFile(process.cwd(), ts.sys.fileExists, 'tsconfig.app.json') ?? ts.findConfigFile(process.cwd(), ts.sys.fileExists, 'tsconfig.json');
    const options = config ? ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, dirname(config)).options : DEFAULTS;

    return { ...options, paths: aliases ?? options.paths, allowJs: true, noEmit: true };
}

const makeProgram = (files, aliases) => ts.createProgram(files, compilerOptions(aliases));

// A test or a story of a component, which renders it and is none of the
// application's: `button.test.tsx`, `Button.stories.jsx`, `__tests__/`.
export const testFile = (file) => /\.(test|spec|stories)\.[jt]sx?$/.test(file) || /[\\/]__tests__[\\/]/.test(file);

// The files of the project these import, from one to the next: their data,
// their hooks, their helpers. Not a library's, nor a test, nor the helpers
// Python has of its own, `@/lib/utils`. Read for their imports alone.
export function importedFiles(files) {
    const options = compilerOptions();
    const found = new Set(files.map((file) => resolve(file)));
    const look = (file) => {
        for (const { fileName: from } of ts.preProcessFile(ts.sys.readFile(file) ?? '', true, true).importedFiles) {
            if (PYTHON_MODULES[from]) continue;

            const target = ts.resolveModuleName(from, file, options, ts.sys).resolvedModule?.resolvedFileName;

            if (!target || /[\\/]node_modules[\\/]/.test(target) || target.endsWith('.d.ts') || !/\.[jt]sx?$/.test(target) || testFile(target)) continue;
            if (!found.has(resolve(target))) {
                found.add(resolve(target));
                look(resolve(target));
            }
        }
    };

    for (const file of [...found]) look(file);
    return [...found];
}

const pythonFile = (file) => join(dirname(file), `${basename(file).replace(/\.[jt]sx?$/, '').replace(/-/g, '_')}.py`);

// The `.py` an import of Python names, where the project holds it: beside the
// file for `./card`, and for `@/components/ui/button` where the tsconfig's
// paths put it, as TypeScript reads them.
function pythonFileOf(from, source, options) {
    if (from.startsWith('./')) return pythonFile(resolve(dirname(source), from));

    for (const [pattern, [target] = []] of Object.entries(options.paths ?? {})) {
        const [head, tail = ''] = pattern.split('*');

        if (target === undefined || !from.startsWith(head) || !from.endsWith(tail) || (!pattern.includes('*') && from !== pattern)) continue;
        return pythonFile(resolve(options.pathsBasePath ?? options.baseUrl ?? process.cwd(), target.replace('*', from.slice(head.length, from.length - tail.length))));
    }
    return undefined;
}

// Each file's Python, or why it is left out; and the `.py` it imports that the
// project has not, `button.py` before `reacthon-ui add button`. Its imports
// are read through the tsconfig's paths, or through `aliases` where given.
export function convertFiles(files, aliases) {
    const paths = files.map((file) => resolve(file));
    const program = makeProgram(paths, aliases);
    const checker = program.getTypeChecker();
    const translated = new Set(paths);
    // Each `.py` and the files that become it: two would write one over the
    // other, `team-card.tsx` and `team_card.tsx`.
    const written = Map.groupBy(paths, pythonFile);

    return paths.map((path) => {
        const other = written.get(pythonFile(path)).find((one) => one !== path);

        if (other) return { file: path, error: `${basename(other)} becomes ${basename(pythonFile(path))} as well` };

        const source = program.getSourceFile(path);
        const missing = source.statements
            .filter((one) => ts.isImportDeclaration(one) && !one.importClause?.isTypeOnly && pythonModule(one.moduleSpecifier.text))
            .map((one) => ({ from: one.moduleSpecifier.text, file: pythonFileOf(one.moduleSpecifier.text, path, program.getCompilerOptions()) }))
            .filter(({ file }) => file !== undefined && !written.has(file) && !existsSync(file));

        try {
            return { file: path, python: moduleTranslator(source, checker, program, translated)(), missing };
        } catch (error) {
            if (!(error instanceof Unsupported)) throw error;
            return { file: path, error: error.message };
        }
    });
}

const PARSED = new Map();

// One source's Python, or why it is left out, its program held in memory, as
// a page holds it, which has no disk: the files it reads, TypeScript's libs
// under `/lib/` and React's types under `/node_modules/`, handed by path.
export function convertSource(text, files) {
    const name = '/component.tsx';
    const held = new Map([...files, [name, text]]);
    // A lib read once, the source at each call.
    const parsed = (path, version) => {
        const known = PARSED.get(path);

        if (path !== name && known?.text === held.get(path)) return known;

        const one = ts.createSourceFile(path, held.get(path), version);

        if (path !== name) PARSED.set(path, one);
        return one;
    };
    const host = {
        getSourceFile: (path, version) => (held.has(path) ? parsed(path, version) : undefined),
        getDefaultLibFileName: () => '/lib/lib.d.ts',
        getDefaultLibLocation: () => '/lib',
        getCurrentDirectory: () => '/',
        getCanonicalFileName: (path) => path,
        useCaseSensitiveFileNames: () => true,
        getNewLine: () => '\n',
        fileExists: (path) => held.has(path),
        readFile: (path) => held.get(path),
        directoryExists: (path) => [...held.keys()].some((one) => one.startsWith(`${path}/`)),
        getDirectories: () => [],
        writeFile: () => {}
    };
    const program = ts.createProgram([name], { ...DEFAULTS, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'], noEmit: true }, host);

    try {
        return { python: moduleTranslator(program.getSourceFile(name), program.getTypeChecker(), program, new Set([name]))() };
    } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
        return { error: error.message };
    }
}
