;; jade-lisp-seed v1: written by Pandora Dee; delete this line to keep your own edits
;; node /Pandora/tools/lisp.js /Pandora/Lisp/examples/hello.jl Pandora
(define who (if (null? *args*) "world" (car *args*)))
(print "Hello," who)
(define (square x) (* x x))
(print "squares:" (map square (range 1 6)))
(print "sum of squares to 100:" (sum (map square (range 1 101))))
(print "a map:" {:name who :len (string-length who)})
