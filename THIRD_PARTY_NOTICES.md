# Third-party notices

`@plasius/tar` depends on the maintained `tar` package, currently 8.0.4, under the dependency alias `tar-engine`. The alias prevents an application's `tar` compatibility override from replacing the engine with this adapter recursively. It does not conceal the upstream name, version, license or registry integrity from scanners.

Upstream: https://github.com/isaacs/node-tar

License: BlueOak-1.0.0. The upstream package includes its license and notices. Its parser and filesystem implementation are not copied or vendored into this package.
