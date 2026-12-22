declare module 'sql.js' {
  export type SqlValue = number | string | Uint8Array | null;

  export interface SqlStatement {
    bind(params?: SqlValue[] | Record<string, SqlValue>): boolean;
    step(): boolean;
    getAsObject(params?: SqlValue[] | Record<string, SqlValue>): Record<string, SqlValue>;
    free(): boolean;
  }

  export interface SqlDatabase {
    run(sql: string, params?: SqlValue[] | Record<string, SqlValue>): SqlDatabase;
    exec(sql: string, params?: SqlValue[] | Record<string, SqlValue>): Array<{
      columns: string[];
      values: SqlValue[][];
    }>;
    prepare(sql: string, params?: SqlValue[] | Record<string, SqlValue>): SqlStatement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlDatabase;
  }

  export interface InitSqlJsOptions {
    locateFile?: (filename: string, prefix: string) => string;
    wasmBinary?: ArrayBuffer | Uint8Array;
  }

  export default function initSqlJs(options?: InitSqlJsOptions): Promise<SqlJsStatic>;
}
