export class Result<T, E> {
  private _ok?: T;
  private _err?: E;
  private _is_ok?: boolean;

  private constructor() {}

  static ok<T, E>(value: T): Result<T, E> {
    const result = new Result<T, E>();
    result._ok = value;
    result._is_ok = true;
    return result;
  }

  static err<T, E>(value: E): Result<T, E> {
    const result = new Result<T, E>();
    result._err = value;
    result._is_ok = false;
    return result;
  }

  get ok(): T {
    if (this.is_err) throw new Error("Not OK.");
    return this._ok as T;
  }

  get err(): E {
    if (this.is_ok) throw new Error("Not an error.");
    return this._err as E;
  }

  get value(): T | E {
    if (this.is_ok) {
      return this._ok as T;
    } else {
      return this._err as E;
    }
  }

  get is_ok(): boolean {
    return this._is_ok === true;
  }
  get is_err(): boolean {
    return !this.is_ok;
  }

  map<N>(mapper: (value: T) => N): Result<N, E> {
    if (this.is_ok) {
      return Result.ok(mapper(this.ok));
    } else {
      return this.cast();
    }
  }

  map_err<N>(mapper: (value: E) => N): Result<T, N> {
    if (this.is_ok) {
      return this.cast();
    } else {
      return Result.err(mapper(this.err));
    }
  }

  cast<NT, NE>(): Result<NT, NE> {
    return this as any as Result<NT, NE>;
  }
}
