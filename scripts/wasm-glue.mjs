// Adapted from Emscripten 4.0.8 libembind.js and libemval.js,
// DYNAMIC_EXECUTION=0 branches. See public/licenses/Emscripten.txt.
export function withoutDynamicExecution(source) {
  function replaceBetween(start, end, replacement) {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from + start.length);
    if (from < 0 || to < 0) throw Error('Unexpected Moonshine WASM glue. Review CSP compatibility.');
    source = source.slice(0, from) + replacement + source.slice(to);
  }

  replaceBetween('var closureArgs=[humanName,throwBindingError,cppInvokerFunc', 'return createNamedFunction(humanName,invokerFn)', `
    if (isAsync) throwBindingError('Async bindings are unsupported in this WASM build');
    const invokerFn = function (...args) {
      const destructors = [];
      const wire = [cppTargetFunc];
      if (isClassMethodFunc) wire.push(argTypes[1].toWireType(destructors, this));
      for (let i = 2; i < argCount; i++) wire.push(argTypes[i].toWireType(destructors, args[i - 2]));
      const result = cppInvokerFunc(...wire);
      if (needsDestructorStack) {
        runDestructors(destructors);
      } else {
        const firstType = isClassMethodFunc ? 1 : 2;
        for (let i = firstType; i < argCount; i++) {
          argTypes[i].destructorFunction?.(wire[i - firstType + 1]);
        }
      }
      if (returns) return argTypes[0].fromWireType(result);
    };
  `);

  replaceBetween('var functionBody=`return function (obj, func, destructorsRef, args)', 'var functionName=`methodCaller', `
    const invokerFunction = (object, func, destructorsRef, pointer) => {
      const args = [];
      for (const type of types) {
        args.push(type.readValueFromPointer(pointer));
        pointer += type.argPackAdvance;
      }
      const result = kind === 1 ? Reflect.construct(func, args) : func.apply(object, args);
      if (!retType.isVoid) return emval_returnValue(retType, destructorsRef, result);
    };
  `);

  replaceBetween('var emval_get_global=', 'function __emval_get_global', 'var emval_get_global=()=>globalThis;');
  if (source.includes('new Function(')) throw Error('Dynamic JavaScript remains in the WASM glue.');
  return source;
}
